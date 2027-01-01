use axum::{
    extract::{Path, State},
    http::StatusCode,
};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;
use validator::Validate;

use crate::{
    auth::AuthUser,
    error::{ApiResult, AppError},
    extract::ValidJson,
    guard,
    models::{ContentStatus, Page, Section},
    response::Data,
    routes::{AppState, public::PageWithSections},
    seo,
};

// `is_system_page` sengaja tidak ada di DTO: klien tidak bisa mengubahnya.
#[derive(Deserialize, Validate)]
#[serde(deny_unknown_fields)]
pub struct NewPage {
    #[validate(length(min = 1, max = 120))]
    title: String,
    slug: String,
    status: Option<ContentStatus>,
    show_in_nav: Option<bool>,
    show_in_footer: Option<bool>,
    nav_order: Option<i32>,
    seo_meta: Option<Value>,
}

#[derive(Deserialize, Validate)]
#[serde(deny_unknown_fields)]
pub struct PagePatch {
    #[validate(length(min = 1, max = 120))]
    title: Option<String>,
    slug: Option<String>,
    status: Option<ContentStatus>,
    show_in_nav: Option<bool>,
    show_in_footer: Option<bool>,
    nav_order: Option<i32>,
    seo_meta: Option<Value>,
}

async fn find(state: &AppState, id: Uuid) -> ApiResult<Page> {
    Ok(
        sqlx::query_as::<_, Page>("SELECT * FROM pages WHERE id = $1")
            .bind(id)
            .fetch_one(&state.db)
            .await?,
    )
}

pub async fn list(_: AuthUser, State(state): State<AppState>) -> ApiResult<Data<Vec<Page>>> {
    let pages = sqlx::query_as::<_, Page>("SELECT * FROM pages ORDER BY nav_order, title")
        .fetch_all(&state.db)
        .await?;
    Ok(Data::list(pages))
}

pub async fn detail(
    _: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> ApiResult<Data<PageWithSections>> {
    let page = find(&state, id).await?;
    let sections = sqlx::query_as::<_, Section>(
        "SELECT * FROM page_sections WHERE page_id = $1 ORDER BY sort_order, created_at",
    )
    .bind(id)
    .fetch_all(&state.db)
    .await?;
    Ok(Data::new(PageWithSections { page, sections }))
}

pub async fn create(
    _: AuthUser,
    State(state): State<AppState>,
    ValidJson(input): ValidJson<NewPage>,
) -> ApiResult<(StatusCode, Data<Page>)> {
    guard::check_slug(&input.slug)?;
    let seo = seo::validate(input.seo_meta.unwrap_or_else(|| json!({})))?;
    let page = sqlx::query_as::<_, Page>(
        "INSERT INTO pages (title, slug, status, show_in_nav, show_in_footer, nav_order, seo_meta)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *",
    )
    .bind(input.title)
    .bind(input.slug)
    .bind(input.status.unwrap_or(ContentStatus::Draft))
    .bind(input.show_in_nav.unwrap_or(false))
    .bind(input.show_in_footer.unwrap_or(false))
    .bind(input.nav_order.unwrap_or(100))
    .bind(seo)
    .fetch_one(&state.db)
    .await?;
    Ok((StatusCode::CREATED, Data::new(page)))
}

pub async fn update(
    _: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    ValidJson(input): ValidJson<PagePatch>,
) -> ApiResult<Data<Page>> {
    let current = find(&state, id).await?;
    let new_slug = input.slug.filter(|s| *s != current.slug);
    let hides = input.status.is_some_and(|s| s != ContentStatus::Published);
    if current.is_system_page && (new_slug.is_some() || hides) {
        return Err(AppError::Forbidden(guard::SYSTEM_PAGE));
    }
    if let Some(slug) = &new_slug {
        guard::check_slug(slug)?;
    }
    let seo = input.seo_meta.map(seo::validate).transpose()?;
    let page = sqlx::query_as::<_, Page>(
        "UPDATE pages SET
            title = COALESCE($2, title), slug = COALESCE($3, slug), status = COALESCE($4, status),
            show_in_nav = COALESCE($5, show_in_nav), show_in_footer = COALESCE($6, show_in_footer),
            nav_order = COALESCE($7, nav_order), seo_meta = COALESCE($8, seo_meta), updated_at = NOW()
         WHERE id = $1 RETURNING *",
    )
    .bind(id)
    .bind(input.title)
    .bind(new_slug)
    .bind(input.status)
    .bind(input.show_in_nav)
    .bind(input.show_in_footer)
    .bind(input.nav_order)
    .bind(seo)
    .fetch_one(&state.db)
    .await?;
    Ok(Data::new(page))
}

/// Salinan selalu draft, tidak tampil di navigasi, dan tanpa blok terkunci.
pub async fn duplicate(
    _: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> ApiResult<(StatusCode, Data<Page>)> {
    let source = find(&state, id).await?;
    let base: String = source.slug.chars().take(52).collect();
    let base = base.trim_end_matches('-');
    let mut tx = state.db.begin().await?;
    let mut slug = format!("{base}-copy");
    let mut n = 1;
    while sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM pages WHERE slug = $1)")
        .bind(&slug)
        .fetch_one(&mut *tx)
        .await?
    {
        n += 1;
        slug = format!("{base}-copy-{n}");
    }
    let title: String = format!("{} (Copy)", source.title)
        .chars()
        .take(120)
        .collect();
    let page = sqlx::query_as::<_, Page>(
        "INSERT INTO pages (title, slug, status, seo_meta, nav_order)
         VALUES ($1, $2, 'draft', $3, $4) RETURNING *",
    )
    .bind(title)
    .bind(slug)
    .bind(source.seo_meta)
    .bind(source.nav_order)
    .fetch_one(&mut *tx)
    .await?;
    sqlx::query(
        "INSERT INTO page_sections (page_id, block_type, label, sort_order, is_visible, content_data)
         SELECT $2, block_type, label, sort_order, is_visible, content_data
         FROM page_sections WHERE page_id = $1 AND NOT is_locked AND block_type <> 'hero'",
    )
    .bind(id)
    .bind(page.id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Data::new(page)))
}

pub async fn remove(
    _: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    if find(&state, id).await?.is_system_page {
        return Err(AppError::Forbidden(guard::SYSTEM_PAGE));
    }
    sqlx::query("DELETE FROM pages WHERE id = $1 AND NOT is_system_page")
        .bind(id)
        .execute(&state.db)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}
