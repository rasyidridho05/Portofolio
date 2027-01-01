//! Integration test terhadap PostgreSQL nyata (`#[sqlx::test]` membuat database baru per test).
use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::{Arc, Mutex},
};

use api::{
    auth::hash_password,
    config::Config,
    routes::{AppState, router},
    storage::{MediaStorage, ObjectInfo, PutOptions, StorageFuture},
};
use axum::{
    Router,
    body::Body,
    extract::ConnectInfo,
    http::{Method, Request, StatusCode, header},
};
use axum_extra::extract::cookie::SameSite;
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sqlx::PgPool;
use tower::ServiceExt;
use uuid::Uuid;

const ORIGIN: &str = "http://localhost:5173";
const PASSWORD: &str = "kata-sandi-panjang-untuk-test";

struct Fixture {
    app: Router,
    db: PgPool,
    cookie: String,
    home: Uuid,
    hero: Uuid,
}

async fn send(
    app: &Router,
    method: Method,
    uri: &str,
    cookie: &str,
    origin: &str,
    body: Option<Value>,
) -> (StatusCode, Value, String) {
    let mut req = Request::builder()
        .method(method)
        .uri(uri)
        .header(header::ORIGIN, origin);
    if !cookie.is_empty() {
        req = req.header(header::COOKIE, cookie);
    }
    let body = match body {
        Some(json) => {
            req = req.header(header::CONTENT_TYPE, "application/json");
            Body::from(json.to_string())
        }
        None => Body::empty(),
    };
    let mut req = req.body(body).unwrap();
    req.extensions_mut()
        .insert(ConnectInfo(SocketAddr::from(([127, 0, 0, 1], 4000))));
    let res = app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let set_cookie = res
        .headers()
        .get(header::SET_COOKIE)
        .map(|v| v.to_str().unwrap().to_owned())
        .unwrap_or_default();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    let mut value: Value = serde_json::from_slice(&bytes)
        .unwrap_or_else(|_| Value::String(String::from_utf8_lossy(&bytes).into_owned()));
    // Buka amplop { data, meta } agar assert lebih ringkas.
    if let Some(data) = value.get("data") {
        assert!(value["meta"].is_object());
        value = data.clone();
    }
    (status, value, set_cookie)
}

impl Fixture {
    async fn new(db: PgPool) -> Self {
        Self::with_storage(db, None).await
    }

    async fn with_storage(db: PgPool, storage: Option<Arc<dyn MediaStorage>>) -> Self {
        sqlx::query("INSERT INTO users (email, password_hash, full_name) VALUES ('admin@example.com', $1, 'Admin')")
            .bind(hash_password(PASSWORD).unwrap())
            .execute(&db).await.unwrap();
        let home: Uuid = sqlx::query_scalar(
            "INSERT INTO pages (title, slug, status, is_system_page) VALUES ('Home', 'home', 'published', TRUE) RETURNING id",
        ).fetch_one(&db).await.unwrap();
        let hero: Uuid = sqlx::query_scalar(
            "INSERT INTO page_sections (page_id, block_type, label, sort_order, is_locked) VALUES ($1, 'hero', 'Hero', 0, TRUE) RETURNING id",
        ).bind(home).fetch_one(&db).await.unwrap();

        let config = Config {
            jwt_secret: "rahasia-khusus-test-minimal-32-karakter".into(),
            cors_origins: vec![ORIGIN.parse().unwrap()],
            cookie_secure: true,
            cookie_same_site: SameSite::Lax,
            cookie_domain: None,
            client_ip_header: None,
            public_site_url: "https://example.dev".into(),
            r2: None,
        };
        let mut state = AppState::new(db.clone(), config).unwrap();
        if let Some(custom) = storage {
            state.storage = custom;
        }
        let app = router(state);
        let (status, _, set_cookie) = send(
            &app,
            Method::POST,
            "/api/v1/auth/login",
            "",
            ORIGIN,
            Some(json!({ "email": "admin@example.com", "password": PASSWORD })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        for flag in ["HttpOnly", "Secure", "SameSite=Lax"] {
            assert!(set_cookie.contains(flag), "{set_cookie}");
        }
        let cookie = set_cookie.split(';').next().unwrap().to_owned();
        Self {
            app,
            db,
            cookie,
            home,
            hero,
        }
    }

    async fn admin(&self, method: Method, path: &str, body: Option<Value>) -> (StatusCode, Value) {
        let (s, v, _) = send(
            &self.app,
            method,
            &format!("/api/v1/admin{path}"),
            &self.cookie,
            ORIGIN,
            body,
        )
        .await;
        (s, v)
    }

    async fn public(&self, path: &str) -> (StatusCode, Value) {
        let (s, v, _) = send(
            &self.app,
            Method::GET,
            &format!("/api/v1/public{path}"),
            "",
            ORIGIN,
            None,
        )
        .await;
        (s, v)
    }

    async fn new_section(&self, page: Uuid, label: &str) -> Uuid {
        let (status, body) = self
            .admin(
                Method::POST,
                "/sections",
                Some(json!({ "page_id": page, "block_type": "rich_text", "label": label })),
            )
            .await;
        assert_eq!(status, StatusCode::CREATED, "{body}");
        body["id"].as_str().unwrap().parse().unwrap()
    }
}

#[sqlx::test]
async fn hero_cannot_be_created_changed_or_deleted(db: PgPool) {
    let f = Fixture::new(db).await;
    let normal = f.new_section(f.home, "Teks").await;
    let (hero, home) = (f.hero, f.home);
    let attempts = [
        (
            Method::POST,
            "/sections".to_owned(),
            Some(json!({ "page_id": home, "block_type": "hero", "label": "x" })),
        ),
        (
            Method::POST,
            "/sections".to_owned(),
            Some(json!({ "page_id": home, "block_type": " HERO ", "label": "x" })),
        ),
        (
            Method::POST,
            "/sections".to_owned(),
            Some(
                json!({ "page_id": home, "block_type": "rich_text", "label": "x", "is_locked": true }),
            ),
        ),
        (
            Method::PATCH,
            format!("/sections/{hero}"),
            Some(json!({ "label": "diubah" })),
        ),
        (
            Method::PATCH,
            format!("/sections/{hero}"),
            Some(json!({ "is_visible": false })),
        ),
        (
            Method::PATCH,
            format!("/sections/{hero}"),
            Some(json!({ "is_locked": false })),
        ),
        (
            Method::PATCH,
            format!("/sections/{normal}"),
            Some(json!({ "block_type": "hero" })),
        ),
        (
            Method::PATCH,
            format!("/sections/{normal}"),
            Some(json!({ "is_locked": true })),
        ),
        (Method::DELETE, format!("/sections/{hero}"), None),
        (
            Method::PATCH,
            format!("/pages/{home}/sections/reorder"),
            Some(json!({ "ids": [normal, hero] })),
        ),
    ];
    for (method, path, body) in attempts {
        let (status, response) = f.admin(method.clone(), &path, body.clone()).await;
        assert_eq!(
            status,
            StatusCode::FORBIDDEN,
            "{method} {path} {body:?} {response}"
        );
    }
    let row: (String, bool, bool, i32) = sqlx::query_as(
        "SELECT label, is_visible, is_locked, sort_order FROM page_sections WHERE id = $1",
    )
    .bind(hero)
    .fetch_one(&f.db)
    .await
    .unwrap();
    assert_eq!(row, ("Hero".to_owned(), true, true, 0));
}

#[sqlx::test]
async fn system_page_is_protected_and_slugs_are_validated(db: PgPool) {
    let f = Fixture::new(db).await;
    let home = format!("/pages/{}", f.home);
    assert_eq!(
        f.admin(Method::DELETE, &home, None).await.0,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        f.admin(Method::PATCH, &home, Some(json!({ "slug": "beranda" })))
            .await
            .0,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        f.admin(Method::PATCH, &home, Some(json!({ "status": "draft" })))
            .await
            .0,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        f.admin(
            Method::PATCH,
            &home,
            Some(json!({ "is_system_page": false }))
        )
        .await
        .0,
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        f.admin(Method::PATCH, &home, Some(json!({ "title": "Beranda" })))
            .await
            .0,
        StatusCode::OK
    );

    for slug in [
        "admin",
        "api",
        "login",
        "projects",
        "assets",
        "sitemap.xml",
        "robots.txt",
    ] {
        let (status, _) = f
            .admin(
                Method::POST,
                "/pages",
                Some(json!({ "title": "x", "slug": slug })),
            )
            .await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{slug}");
    }
    let new = json!({ "title": "Speaking", "slug": "speaking" });
    let (status, page) = f.admin(Method::POST, "/pages", Some(new.clone())).await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(
        f.admin(Method::POST, "/pages", Some(new)).await.0,
        StatusCode::CONFLICT
    );
    let path = format!("/pages/{}", page["id"].as_str().unwrap());
    assert_eq!(
        f.admin(Method::DELETE, &path, None).await.0,
        StatusCode::NO_CONTENT
    );
}

#[sqlx::test]
async fn reorder_requires_the_exact_set(db: PgPool) {
    let f = Fixture::new(db).await;
    let a = f.new_section(f.home, "A").await;
    let b = f.new_section(f.home, "B").await;
    let path = format!("/pages/{}/sections/reorder", f.home);
    for ids in [json!([a]), json!([a, a]), json!([a, b, Uuid::new_v4()])] {
        assert_eq!(
            f.admin(Method::PATCH, &path, Some(json!({ "ids": ids })))
                .await
                .0,
            StatusCode::BAD_REQUEST
        );
    }
    assert_eq!(
        f.admin(Method::PATCH, &path, Some(json!({ "ids": [b, a] })))
            .await
            .0,
        StatusCode::NO_CONTENT
    );
    let (_, page) = f.public("/pages/home").await;
    let labels: Vec<&str> = page["sections"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| s["label"].as_str().unwrap())
        .collect();
    assert_eq!(labels, ["B", "A"]);
}

#[sqlx::test]
async fn public_read_hides_drafts_hidden_blocks_and_hero(db: PgPool) {
    let f = Fixture::new(db).await;
    let hidden = f.new_section(f.home, "Tersembunyi").await;
    f.admin(
        Method::PATCH,
        &format!("/sections/{hidden}"),
        Some(json!({ "is_visible": false })),
    )
    .await;
    let (status, page) = f.public("/pages/home").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(page["sections"], json!([]));

    f.admin(
        Method::POST,
        "/pages",
        Some(json!({ "title": "Lab", "slug": "lab", "show_in_nav": true })),
    )
    .await;
    assert_eq!(f.public("/pages/lab").await.0, StatusCode::NOT_FOUND);
    assert_eq!(f.public("/site/bootstrap").await.1["nav"], json!([]));

    sqlx::query(
        "INSERT INTO projects (title, slug, summary, category, role, year, status) VALUES
         ('Terbit', 'terbit', 's', 'web', 'dev', 2026, 'published'),
         ('Draft', 'draft', 's', 'web', 'dev', 2026, 'draft')",
    )
    .execute(&f.db)
    .await
    .unwrap();
    let (_, list) = f.public("/projects").await;
    assert_eq!(list.as_array().unwrap().len(), 1);
    assert_eq!(f.public("/projects/terbit").await.0, StatusCode::OK);
    assert_eq!(f.public("/projects/draft").await.0, StatusCode::NOT_FOUND);
}

#[sqlx::test]
async fn auth_origin_and_input_are_enforced(db: PgPool) {
    let f = Fixture::new(db).await;
    let pages = "/api/v1/admin/pages";
    for cookie in ["", "session=bukan.token.valid"] {
        assert_eq!(
            send(&f.app, Method::GET, pages, cookie, ORIGIN, None)
                .await
                .0,
            StatusCode::UNAUTHORIZED
        );
    }
    let body = json!({ "title": "x", "slug": "x" });
    assert_eq!(
        send(
            &f.app,
            Method::POST,
            pages,
            &f.cookie,
            "https://evil.example",
            Some(body)
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    let (status, _) = f
        .admin(
            Method::POST,
            "/sections",
            Some(json!({
                "page_id": f.home, "block_type": "cta_banner", "label": "x",
                "content_data": { "button": { "href": "javascript:alert(1)" } }
            })),
        )
        .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
}

#[sqlx::test]
async fn login_is_rate_limited(db: PgPool) {
    let f = Fixture::new(db).await;
    let bad = json!({ "email": "admin@example.com", "password": "salah" });
    let mut statuses = Vec::new();
    for _ in 0..6 {
        statuses.push(
            send(
                &f.app,
                Method::POST,
                "/api/v1/auth/login",
                "",
                ORIGIN,
                Some(bad.clone()),
            )
            .await
            .0,
        );
    }
    // Login sukses di fixture sudah memakai 1 dari 5 jatah.
    assert_eq!(statuses[..4], [StatusCode::UNAUTHORIZED; 4]);
    assert_eq!(statuses[5], StatusCode::TOO_MANY_REQUESTS);
}

#[sqlx::test]
async fn unknown_block_types_and_bad_shapes_are_rejected(db: PgPool) {
    let f = Fixture::new(db).await;
    let cases = [
        ("marquee", json!({})),
        ("cta_banner", json!({})),
        ("cta_banner", json!({ "headline": "x", "html": "<script>" })),
        (
            "stats_row",
            json!({ "items": [{ "label": "a", "value": "1" }] }),
        ),
        (
            "media_showcase",
            json!({ "items": [{ "url": "https://x.dev/a.png", "alt": "" }] }),
        ),
    ];
    for (block_type, content) in cases {
        let (status, body) = f.admin(Method::POST, "/sections", Some(json!({
            "page_id": f.home, "block_type": block_type, "label": "x", "content_data": content
        }))).await;
        assert_eq!(
            status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{block_type} {body}"
        );
        assert_eq!(body["error"]["code"], "validation");
    }
}

#[sqlx::test]
async fn sitemap_and_robots(db: PgPool) {
    let f = Fixture::new(db).await;
    for (slug, status, seo) in [
        ("lab", "published", json!({})),
        ("rahasia", "published", json!({ "noindex": true })),
        ("belum", "draft", json!({})),
    ] {
        let (code, _) = f
            .admin(
                Method::POST,
                "/pages",
                Some(json!({ "title": slug, "slug": slug, "status": status, "seo_meta": seo })),
            )
            .await;
        assert_eq!(code, StatusCode::CREATED);
    }
    let (code, _) = f
        .admin(
            Method::POST,
            "/projects",
            Some(json!({ "title": "A", "slug": "a", "status": "published" })),
        )
        .await;
    assert_eq!(code, StatusCode::CREATED);

    let (status, xml, _) = send(&f.app, Method::GET, "/sitemap.xml", "", ORIGIN, None).await;
    assert_eq!(status, StatusCode::OK);
    let xml = xml.as_str().unwrap();
    let doc = roxmltree::Document::parse(xml).expect("XML valid");
    assert_eq!(doc.root_element().tag_name().name(), "urlset");
    let locs: Vec<&str> = doc
        .descendants()
        .filter(|n| n.has_tag_name((doc.root_element().tag_name().namespace().unwrap(), "loc")))
        .filter_map(|n| n.text())
        .collect();
    assert_eq!(
        locs,
        [
            "https://example.dev/",
            "https://example.dev/lab",
            "https://example.dev/projects/a"
        ]
    );
    assert_eq!(xml.matches("<lastmod>").count(), 3);

    let (_, robots, _) = send(&f.app, Method::GET, "/robots.txt", "", ORIGIN, None).await;
    let robots = robots.as_str().unwrap();
    for line in [
        "Allow: /",
        "Disallow: /admin",
        "Disallow: /login",
        "Disallow: /api",
        "Sitemap: https://example.dev/sitemap.xml",
    ] {
        assert!(robots.lines().any(|l| l == line), "{line}");
    }
}

#[sqlx::test]
async fn admin_crud_contact_and_duplicate(db: PgPool) {
    let f = Fixture::new(db).await;
    sqlx::query("INSERT INTO site_settings (id) VALUES (1)")
        .execute(&f.db)
        .await
        .unwrap();

    let contact = |website: &str| json!({ "name": "Ana", "email": "ana@example.com", "message": "Halo, ingin bekerja sama.", "website": website });
    for website in ["", "http://spam.example"] {
        let (s, _, _) = send(
            &f.app,
            Method::POST,
            "/api/v1/public/contact",
            "",
            ORIGIN,
            Some(contact(website)),
        )
        .await;
        assert_eq!(s, StatusCode::CREATED);
    }
    let (_, messages) = f.admin(Method::GET, "/messages?status=unread", None).await;
    assert_eq!(
        messages.as_array().unwrap().len(),
        1,
        "honeypot tidak disimpan"
    );

    let (_, project) = f
        .admin(
            Method::POST,
            "/projects",
            Some(json!({ "title": "A", "slug": "a", "summary": "lama" })),
        )
        .await;
    let path = format!("/projects/{}", project["id"].as_str().unwrap());
    let (status, patched) = f
        .admin(Method::PATCH, &path, Some(json!({ "status": "published" })))
        .await;
    assert_eq!(
        (status, &patched["summary"]),
        (StatusCode::OK, &json!("lama"))
    );
    let hero_block = json!({ "case_study_blocks": [{ "block_type": "hero", "content_data": {} }] });
    assert_eq!(
        f.admin(Method::PATCH, &path, Some(hero_block)).await.0,
        StatusCode::FORBIDDEN
    );

    let (status, settings) = f
        .admin(
            Method::PATCH,
            "/settings",
            Some(json!({ "footer_note": "Baru" })),
        )
        .await;
    assert_eq!(
        (status, &settings["footer_note"]),
        (StatusCode::OK, &json!("Baru"))
    );

    let (status, copy) = f
        .admin(Method::POST, &format!("/pages/{}/duplicate", f.home), None)
        .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(
        (&copy["slug"], &copy["status"], &copy["is_system_page"]),
        (&json!("home-copy"), &json!("draft"), &json!(false))
    );
    let (_, detail) = f
        .admin(
            Method::GET,
            &format!("/pages/{}", copy["id"].as_str().unwrap()),
            None,
        )
        .await;
    assert_eq!(detail["sections"], json!([]), "hero tidak ikut disalin");

    assert_eq!(
        f.admin(Method::GET, "/dashboard/stats", None).await.1["messages_unread"],
        1
    );
    let (status, body, _) = send(&f.app, Method::GET, "/api/v1/tidak-ada", "", ORIGIN, None).await;
    assert_eq!(
        (status, &body["error"]["code"]),
        (StatusCode::NOT_FOUND, &json!("not_found"))
    );
}

#[derive(Default)]
struct MemoryStorage {
    objects: Mutex<HashMap<String, (String, Vec<u8>)>>,
}

impl MemoryStorage {
    fn put(&self, key: &str, mime: &str, bytes: &[u8]) {
        self.objects
            .lock()
            .unwrap()
            .insert(key.to_owned(), (mime.to_owned(), bytes.to_vec()));
    }

    fn contains(&self, key: &str) -> bool {
        self.objects.lock().unwrap().contains_key(key)
    }
}

impl MediaStorage for MemoryStorage {
    fn public_url(&self, object_key: &str) -> String {
        format!("https://media.example.dev/{object_key}")
    }

    fn presign_put<'a>(
        &'a self,
        object_key: &'a str,
        _: PutOptions<'a>,
    ) -> StorageFuture<'a, String> {
        let url = format!("https://r2.test/upload/{object_key}");
        Box::pin(async move { Ok(url) })
    }

    fn head<'a>(&'a self, object_key: &'a str) -> StorageFuture<'a, Option<ObjectInfo>> {
        let out = self
            .objects
            .lock()
            .unwrap()
            .get(object_key)
            .map(|(mime, data)| ObjectInfo {
                size: data.len() as i64,
                content_type: Some(mime.clone()),
            });
        Box::pin(async move { Ok(out) })
    }

    fn read_prefix<'a>(
        &'a self,
        object_key: &'a str,
        max_bytes: u64,
    ) -> StorageFuture<'a, Vec<u8>> {
        let out = self
            .objects
            .lock()
            .unwrap()
            .get(object_key)
            .map(|(_, data)| data.iter().take(max_bytes as usize).copied().collect())
            .unwrap_or_default();
        Box::pin(async move { Ok(out) })
    }

    fn delete<'a>(&'a self, object_key: &'a str) -> StorageFuture<'a, ()> {
        self.objects.lock().unwrap().remove(object_key);
        Box::pin(async { Ok(()) })
    }
}

#[sqlx::test]
async fn media_presign_confirm_usage_and_force_delete(db: PgPool) {
    let mem = Arc::new(MemoryStorage::default());
    let f = Fixture::with_storage(db, Some(mem.clone())).await;

    // MIME tidak valid & ukuran terlalu besar ditolak.
    let (status, _) = f
        .admin(
            Method::POST,
            "/media/presign",
            Some(json!({ "mime_type": "application/pdf", "size_bytes": 1024 })),
        )
        .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);

    // SVG presign menyertakan Content-Disposition: attachment.
    let (status, svg_pre) = f
        .admin(
            Method::POST,
            "/media/presign",
            Some(json!({ "mime_type": "image/svg+xml", "size_bytes": 128 })),
        )
        .await;
    assert_eq!(status, StatusCode::OK, "{svg_pre}");
    assert_eq!(svg_pre["headers"]["Content-Disposition"], "attachment");
    let svg_key = svg_pre["object_key"].as_str().unwrap();
    mem.put(svg_key, "image/svg+xml", b"<svg><script>alert(1)</script></svg>");
    let (status, _) = f
        .admin(
            Method::POST,
            "/media/confirm",
            Some(json!({ "object_key": svg_key, "alt_text": "Icon" })),
        )
        .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(!mem.contains(svg_key), "SVG berbahaya harus dihapus dari R2");

    // Upload PNG valid + confirm.
    let (status, pre) = f
        .admin(
            Method::POST,
            "/media/presign",
            Some(json!({ "mime_type": "image/png", "size_bytes": 24 })),
        )
        .await;
    assert_eq!(status, StatusCode::OK, "{pre}");
    let key = pre["object_key"].as_str().unwrap();
    let public_url = pre["public_url"].as_str().unwrap();
    mem.put(key, "image/png", b"\x89PNG\r\n\x1a\n0123456789abcdef");

    // alt_text kosong ditolak.
    let (status, _) = f
        .admin(
            Method::POST,
            "/media/confirm",
            Some(json!({ "object_key": key, "alt_text": "   " })),
        )
        .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);

    let (status, asset) = f
        .admin(
            Method::POST,
            "/media/confirm",
            Some(json!({ "object_key": key, "alt_text": "Hero mockup", "width": 1200, "height": 800 })),
        )
        .await;
    assert_eq!(status, StatusCode::CREATED, "{asset}");
    let asset_id = asset["id"].as_str().unwrap();

    // Pakai aset di project thumbnail_id, section media_showcase, dan seo_meta.og_image_url.
    let (status, _) = f
        .admin(
            Method::POST,
            "/projects",
            Some(json!({
                "title": "Glass UI",
                "slug": "glass-ui",
                "thumbnail_id": asset_id,
                "status": "published"
            })),
        )
        .await;
    assert_eq!(status, StatusCode::CREATED);

    let (status, _) = f
        .admin(
            Method::POST,
            "/sections",
            Some(json!({
                "page_id": f.home,
                "block_type": "media_showcase",
                "label": "Galeri",
                "content_data": {
                    "title": "Galeri",
                    "layout": "full",
                    "items": [{ "url": public_url, "alt": "Hero mockup", "caption": "" }]
                }
            })),
        )
        .await;
    assert_eq!(status, StatusCode::CREATED);

    let (status, _) = f
        .admin(
            Method::PATCH,
            &format!("/pages/{}", f.home),
            Some(json!({ "seo_meta": { "og_image_url": public_url } })),
        )
        .await;
    assert_eq!(status, StatusCode::OK);

    // Hapus tanpa force → 409 dengan daftar pemakaian.
    let (status, body) = f
        .admin(Method::DELETE, &format!("/media/{asset_id}"), None)
        .await;
    assert_eq!(status, StatusCode::CONFLICT, "{body}");
    assert_eq!(body["error"]["code"], "in_use");
    assert_eq!(body["error"]["details"]["usages"].as_array().unwrap().len(), 3);
    assert!(mem.contains(key));

    // Hapus dengan ?force=true → 204 dan objek R2 ikut terhapus.
    let (status, _) = f
        .admin(
            Method::DELETE,
            &format!("/media/{asset_id}?force=true"),
            None,
        )
        .await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    assert!(!mem.contains(key));
}

#[sqlx::test]
async fn edge_meta_endpoint_returns_page_project_and_404_metadata(db: PgPool) {
    let f = Fixture::new(db).await;
    let (status, home_meta) = f.public("/meta?path=/").await;
    assert_eq!(status, StatusCode::OK, "{home_meta}");
    assert_eq!(home_meta["found"], true);
    assert_eq!(home_meta["canonical_url"], "https://example.dev/");
    assert_eq!(home_meta["json_ld"].as_array().unwrap().len(), 2);

    let (status, _) = f
        .admin(
            Method::POST,
            "/projects",
            Some(json!({
                "title": "Edge Case",
                "slug": "edge-case",
                "summary": "Ringkasan proyek",
                "year": 2027,
                "status": "published",
                "seo_meta": { "title": "Custom Project SEO" }
            })),
        )
        .await;
    assert_eq!(status, StatusCode::CREATED);

    let (status, proj_meta) = f.public("/meta?path=/projects/edge-case").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(proj_meta["found"], true);
    assert_eq!(proj_meta["title"], "Custom Project SEO");
    assert_eq!(proj_meta["og_type"], "article");
    assert_eq!(proj_meta["canonical_url"], "https://example.dev/projects/edge-case");

    let (status, missing) = f.public("/meta?path=/tidak-ada").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(missing["found"], false);
    assert_eq!(missing["noindex"], true);
}
