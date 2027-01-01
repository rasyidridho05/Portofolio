use axum::{
    extract::{Path, Query, State},
    http::{StatusCode, header},
    response::IntoResponse,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::{
    error::{ApiResult, AppError},
    extract::JsonBody,
    models::{Page, Project, Section},
    response::Data,
    routes::{AppState, admin, projects::SELECT_PROJECT},
    seo,
};

#[derive(Clone, Serialize, sqlx::FromRow)]
pub struct NavItem {
    title: String,
    slug: String,
    show_in_nav: bool,
    show_in_footer: bool,
}

#[derive(Serialize)]
pub struct Bootstrap {
    settings: Option<admin::Settings>,
    nav: Vec<NavItem>,
    footer: Vec<NavItem>,
}

#[derive(Serialize)]
pub struct PageWithSections {
    #[serde(flatten)]
    pub page: Page,
    pub sections: Vec<Section>,
}

pub async fn bootstrap(State(state): State<AppState>) -> ApiResult<impl IntoResponse> {
    let settings = admin::load_settings(&state).await?;
    let items = sqlx::query_as::<_, NavItem>(
        "SELECT title, slug, show_in_nav, show_in_footer FROM pages
         WHERE status = 'published' AND (show_in_nav OR show_in_footer)
         ORDER BY nav_order, title",
    )
    .fetch_all(&state.db)
    .await?;
    let nav = items.iter().filter(|i| i.show_in_nav).cloned().collect();
    let footer = items.into_iter().filter(|i| i.show_in_footer).collect();
    Ok((
        [(
            header::CACHE_CONTROL,
            "public, max-age=60, stale-while-revalidate=300",
        )],
        Data::new(Bootstrap {
            settings,
            nav,
            footer,
        }),
    ))
}

pub async fn page(
    State(state): State<AppState>,
    Path(slug): Path<String>,
) -> ApiResult<Data<PageWithSections>> {
    let page =
        sqlx::query_as::<_, Page>("SELECT * FROM pages WHERE slug = $1 AND status = 'published'")
            .bind(slug)
            .fetch_one(&state.db)
            .await?;
    // Hero dirender statis di frontend, jadi tidak pernah dikirim ke renderer dinamis.
    let sections = sqlx::query_as::<_, Section>(
        "SELECT * FROM page_sections
         WHERE page_id = $1 AND is_visible AND NOT is_locked AND block_type <> 'hero'
         ORDER BY sort_order, created_at",
    )
    .bind(page.id)
    .fetch_all(&state.db)
    .await?;
    Ok(Data::new(PageWithSections { page, sections }))
}

#[derive(Deserialize)]
pub struct ProjectFilter {
    category: Option<String>,
    featured: Option<bool>,
    limit: Option<i64>,
}

pub async fn projects(
    State(state): State<AppState>,
    Query(filter): Query<ProjectFilter>,
) -> ApiResult<Data<Vec<Project>>> {
    let sql = format!(
        "{SELECT_PROJECT}
         WHERE p.status = 'published'
           AND ($1::text IS NULL OR p.category = $1)
           AND ($2::bool IS NULL OR p.is_featured = $2)
         ORDER BY p.featured_order, p.year DESC, p.title
         LIMIT $3"
    );
    let rows = sqlx::query_as::<_, Project>(sqlx::AssertSqlSafe(sql))
        .bind(filter.category.filter(|c| !c.is_empty()))
        .bind(filter.featured)
        .bind(filter.limit.unwrap_or(50).clamp(1, 100))
        .fetch_all(&state.db)
        .await?;
    Ok(Data::list(rows))
}

pub async fn project(
    State(state): State<AppState>,
    Path(slug): Path<String>,
) -> ApiResult<Data<Project>> {
    let sql = format!("{SELECT_PROJECT} WHERE p.slug = $1 AND p.status = 'published'");
    let row = sqlx::query_as::<_, Project>(sqlx::AssertSqlSafe(sql))
        .bind(slug)
        .fetch_one(&state.db)
        .await?;
    Ok(Data::new(row))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ContactInput {
    name: String,
    email: String,
    #[serde(default)]
    subject: String,
    message: String,
    #[serde(default)]
    budget: String,
    #[serde(default)]
    timeline: String,
    /// Honeypot: manusia tidak melihat field ini.
    #[serde(default)]
    website: String,
}

pub async fn contact(
    State(state): State<AppState>,
    JsonBody(input): JsonBody<ContactInput>,
) -> ApiResult<(StatusCode, Data<serde_json::Value>)> {
    let accepted = || {
        (
            StatusCode::CREATED,
            Data::new(serde_json::json!({ "received": true })),
        )
    };
    // Bot dibalas seolah berhasil, tanpa menyimpan apa pun.
    if !input.website.is_empty() {
        return Ok(accepted());
    }
    let len = |s: &str| s.trim().chars().count();
    if !(1..=100).contains(&len(&input.name))
        || !(10..=5000).contains(&len(&input.message))
        || len(&input.subject) > 150
        || len(&input.budget) > 100
        || len(&input.timeline) > 100
        || len(&input.email) > 254
        || !validator::ValidateEmail::validate_email(&input.email.trim())
    {
        return Err(AppError::Validation(
            "Periksa nama, email, dan pesan (10-5000 karakter)".into(),
        ));
    }
    let mut message = input.message.trim().to_owned();
    for (label, value) in [("Anggaran", &input.budget), ("Timeline", &input.timeline)] {
        if !value.trim().is_empty() {
            message.push_str(&format!("\n\n{label}: {}", value.trim()));
        }
    }
    let subject = Some(input.subject.trim()).filter(|s| !s.is_empty());
    sqlx::query("INSERT INTO contact_messages (sender_name, sender_email, subject, message) VALUES ($1,$2,$3,$4)")
        .bind(input.name.trim())
        .bind(input.email.trim())
        .bind(subject)
        .bind(message)
        .execute(&state.db)
        .await?;
    Ok(accepted())
}

pub async fn sitemap(State(state): State<AppState>) -> ApiResult<impl IntoResponse> {
    let rows: Vec<(String, DateTime<Utc>)> = sqlx::query_as(
        "SELECT CASE WHEN slug = 'home' THEN '/' ELSE '/' || slug END, updated_at FROM pages
         WHERE status = 'published' AND COALESCE(seo_meta->>'noindex', 'false') <> 'true'
         UNION ALL
         SELECT '/projects/' || slug, updated_at FROM projects
         WHERE status = 'published' AND COALESCE(seo_meta->>'noindex', 'false') <> 'true'
         ORDER BY 1",
    )
    .fetch_all(&state.db)
    .await?;
    Ok((
        [(header::CONTENT_TYPE, "application/xml; charset=utf-8")],
        seo::sitemap(&state.config.public_site_url, &rows),
    ))
}

pub async fn robots(State(state): State<AppState>) -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "text/plain; charset=utf-8")],
        seo::robots(&state.config.public_site_url),
    )
}
