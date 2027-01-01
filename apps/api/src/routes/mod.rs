mod admin;
mod auth;
mod media;
mod meta;
mod pages;
mod projects;
mod public;
mod sections;

use std::{
    net::{IpAddr, SocketAddr},
    sync::Arc,
    time::Duration,
};

use axum::{
    Json, Router,
    body::to_bytes,
    extract::{ConnectInfo, DefaultBodyLimit, Request, State},
    http::{HeaderName, HeaderValue, Method, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, patch, post},
};
use sqlx::PgPool;
use tower_governor::{
    GovernorError, GovernorLayer, governor::GovernorConfigBuilder, key_extractor::KeyExtractor,
};
use tower_http::{
    compression::CompressionLayer, cors::CorsLayer, set_header::SetResponseHeaderLayer,
    trace::TraceLayer,
};

use crate::{
    config::Config,
    error::AppError,
    storage::{DisabledStorage, MediaStorage, R2Storage},
};

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub config: Arc<Config>,
    /// Hash pembanding agar waktu respons sama untuk email yang tidak terdaftar.
    pub dummy_hash: Arc<str>,
    pub storage: Arc<dyn MediaStorage>,
}

impl AppState {
    pub fn new(db: PgPool, config: Config) -> anyhow::Result<Self> {
        let dummy_hash = crate::auth::hash_password("dummy-password-for-timing")?;
        let storage: Arc<dyn MediaStorage> = match &config.r2 {
            Some(r2) => Arc::new(R2Storage::new(r2)),
            None => {
                tracing::warn!("R2_* belum diisi: upload Media Library nonaktif");
                Arc::new(DisabledStorage)
            }
        };
        Ok(Self {
            db,
            config: Arc::new(config),
            dummy_hash: dummy_hash.into(),
            storage,
        })
    }
}

/// IP klien untuk rate limit. Header hanya dipercaya jika dikonfigurasi,
/// dan diambil nilai paling kanan (ditambahkan oleh proxy kita, bukan klien).
#[derive(Clone)]
struct ClientIp(Option<HeaderName>);

impl KeyExtractor for ClientIp {
    type Key = IpAddr;

    fn extract<T>(&self, req: &axum::http::Request<T>) -> Result<IpAddr, GovernorError> {
        let from_header = self.0.as_ref().and_then(|name| {
            req.headers()
                .get_all(name)
                .iter()
                .next_back()?
                .to_str()
                .ok()?
                .rsplit(',')
                .next()?
                .trim()
                .parse()
                .ok()
        });
        from_header
            .or_else(|| {
                req.extensions()
                    .get::<ConnectInfo<SocketAddr>>()
                    .map(|c| c.0.ip())
            })
            .ok_or(GovernorError::UnableToExtractKey)
    }
}

/// Anti-CSRF: request mutasi dari browser harus berasal dari origin yang diizinkan.
async fn check_origin(
    State(state): State<AppState>,
    req: Request,
    next: Next,
) -> Result<Response, AppError> {
    let safe = matches!(*req.method(), Method::GET | Method::HEAD | Method::OPTIONS);
    let foreign = req
        .headers()
        .get(header::ORIGIN)
        .is_some_and(|o| !state.config.cors_origins.contains(o));
    if !safe && foreign {
        return Err(AppError::Forbidden("Origin tidak diizinkan"));
    }
    Ok(next.run(req).await)
}

/// `burst` percobaan beruntun, lalu 1 tambahan tiap `every` detik per IP.
fn rate_limit(
    state: &AppState,
    burst: u32,
    every: u64,
) -> GovernorLayer<ClientIp, governor::middleware::NoOpMiddleware, axum::body::Body> {
    let config = GovernorConfigBuilder::default()
        .period(Duration::from_secs(every))
        .burst_size(burst)
        .key_extractor(ClientIp(state.config.client_ip_header.clone()))
        .finish()
        .expect("konfigurasi rate limit statis selalu valid");
    // Buang entri IP yang sudah tidak aktif agar memori tidak terus bertambah.
    let limiter = config.limiter().clone();
    tokio::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(60));
        loop {
            tick.tick().await;
            limiter.retain_recent();
        }
    });
    GovernorLayer::new(config)
}

/// Menyeragamkan error bawaan framework (404, 405, 413, 429, ...) ke bentuk JSON API.
async fn json_errors(req: Request, next: Next) -> Response {
    let res = next.run(req).await;
    let status = res.status();
    let is_json = res
        .headers()
        .get(header::CONTENT_TYPE)
        .is_some_and(|v| v.as_bytes().starts_with(b"application/json"));
    if !(status.is_client_error() || status.is_server_error()) || is_json {
        return res;
    }
    let (parts, body) = res.into_parts();
    let text = to_bytes(body, 4096).await.unwrap_or_default();
    let code = match status {
        StatusCode::NOT_FOUND => "not_found",
        StatusCode::METHOD_NOT_ALLOWED => "method_not_allowed",
        StatusCode::PAYLOAD_TOO_LARGE => "payload_too_large",
        StatusCode::TOO_MANY_REQUESTS => "rate_limited",
        s if s.is_server_error() => "internal",
        _ => "bad_request",
    };
    let message = match String::from_utf8_lossy(&text).trim() {
        "" => status.canonical_reason().unwrap_or("Error").to_owned(),
        text => text.to_owned(),
    };
    let mut out = (
        status,
        Json(serde_json::json!({ "error": { "code": code, "message": message } })),
    )
        .into_response();
    for (name, value) in &parts.headers {
        if name != header::CONTENT_TYPE && name != header::CONTENT_LENGTH {
            out.headers_mut().insert(name, value.clone());
        }
    }
    out
}

pub fn router(state: AppState) -> Router {
    let public = Router::new()
        .route("/site/bootstrap", get(public::bootstrap))
        .route("/pages/{slug}", get(public::page))
        .route("/projects", get(public::projects))
        .route("/projects/{slug}", get(public::project))
        .route("/meta", get(meta::meta))
        .route(
            "/contact",
            post(public::contact).layer(rate_limit(&state, 3, 60)),
        );

    let auth_routes = Router::new()
        .route("/login", post(auth::login).layer(rate_limit(&state, 5, 12)))
        .route("/logout", post(auth::logout))
        .route("/me", get(auth::me));

    let admin_routes = Router::new()
        .route("/dashboard/stats", get(admin::stats))
        .route("/pages", get(pages::list).post(pages::create))
        .route(
            "/pages/{id}",
            get(pages::detail)
                .patch(pages::update)
                .delete(pages::remove),
        )
        .route("/pages/{id}/duplicate", post(pages::duplicate))
        .route("/pages/{id}/sections/reorder", patch(sections::reorder))
        .route("/sections", post(sections::create))
        .route(
            "/sections/{id}",
            patch(sections::update).delete(sections::remove),
        )
        .route("/projects", get(projects::list).post(projects::create))
        .route(
            "/projects/{id}",
            get(projects::detail)
                .patch(projects::update)
                .delete(projects::remove),
        )
        .route("/media", get(media::list))
        .route("/media/presign", post(media::presign))
        .route("/media/confirm", post(media::confirm))
        .route("/media/discard", post(media::discard))
        .route(
            "/media/{id}",
            patch(media::update).delete(media::remove),
        )
        .route("/media/{id}/usage", get(media::usage))
        .route("/messages", get(admin::messages))
        .route(
            "/messages/{id}",
            patch(admin::message_update).delete(admin::message_remove),
        )
        .route(
            "/settings",
            get(admin::settings).patch(admin::settings_update),
        );

    let protected = Router::new()
        .nest("/auth", auth_routes)
        .nest("/admin", admin_routes)
        .layer(SetResponseHeaderLayer::overriding(
            header::CACHE_CONTROL,
            HeaderValue::from_static("no-store"),
        ))
        .layer(middleware::from_fn_with_state(state.clone(), check_origin));

    let cors = CorsLayer::new()
        .allow_origin(state.config.cors_origins.clone())
        .allow_methods([Method::GET, Method::POST, Method::PATCH, Method::DELETE])
        .allow_headers([header::CONTENT_TYPE])
        .allow_credentials(true);

    let security = [
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (header::X_FRAME_OPTIONS, "DENY"),
        (header::REFERRER_POLICY, "strict-origin-when-cross-origin"),
        (
            header::CONTENT_SECURITY_POLICY,
            "default-src 'none'; frame-ancestors 'none'",
        ),
        (
            HeaderName::from_static("permissions-policy"),
            "camera=(), microphone=(), geolocation=()",
        ),
    ];
    let mut app = Router::new()
        .route("/healthz", get(|| async { "ok" }))
        .route("/sitemap.xml", get(public::sitemap))
        .route("/robots.txt", get(public::robots))
        .nest("/api/v1", protected.nest("/public", public))
        .layer(DefaultBodyLimit::max(256 * 1024))
        .layer(middleware::from_fn(json_errors))
        .layer(cors);
    for (name, value) in security {
        app = app.layer(SetResponseHeaderLayer::if_not_present(
            name,
            HeaderValue::from_static(value),
        ));
    }
    if state.config.cookie_secure {
        app = app.layer(SetResponseHeaderLayer::if_not_present(
            header::STRICT_TRANSPORT_SECURITY,
            HeaderValue::from_static("max-age=31536000"),
        ));
    }
    app.layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}
