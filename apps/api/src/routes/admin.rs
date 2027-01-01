//! Statistik, inbox pesan, dan pengaturan global.
use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use uuid::Uuid;

use crate::{
    auth::AuthUser,
    error::{ApiResult, AppError},
    extract::JsonBody,
    guard,
    response::Data,
    routes::AppState,
};

#[derive(Serialize, sqlx::FromRow)]
pub struct Stats {
    pages_published: i64,
    pages_draft: i64,
    projects_total: i64,
    messages_unread: i64,
    media_count: i64,
    media_bytes: i64,
}

pub async fn stats(_: AuthUser, State(state): State<AppState>) -> ApiResult<Data<Stats>> {
    let stats = sqlx::query_as::<_, Stats>(
        "SELECT
            (SELECT COUNT(*) FROM pages WHERE status = 'published') AS pages_published,
            (SELECT COUNT(*) FROM pages WHERE status = 'draft') AS pages_draft,
            (SELECT COUNT(*) FROM projects) AS projects_total,
            (SELECT COUNT(*) FROM contact_messages WHERE status = 'unread') AS messages_unread,
            (SELECT COUNT(*) FROM media_assets) AS media_count,
            (SELECT COALESCE(SUM(size_bytes), 0)::BIGINT FROM media_assets) AS media_bytes",
    )
    .fetch_one(&state.db)
    .await?;
    Ok(Data::new(stats))
}

#[derive(Serialize, sqlx::FromRow)]
pub struct Message {
    id: Uuid,
    sender_name: String,
    sender_email: String,
    subject: Option<String>,
    message: String,
    status: String,
    created_at: DateTime<Utc>,
}

const STATUSES: [&str; 3] = ["unread", "read", "archived"];

#[derive(Deserialize)]
pub struct MessageFilter {
    status: Option<String>,
}

pub async fn messages(
    _: AuthUser,
    State(state): State<AppState>,
    Query(filter): Query<MessageFilter>,
) -> ApiResult<Data<Vec<Message>>> {
    let rows = sqlx::query_as::<_, Message>(
        "SELECT * FROM contact_messages WHERE ($1::text IS NULL OR status = $1)
         ORDER BY created_at DESC LIMIT 500",
    )
    .bind(filter.status)
    .fetch_all(&state.db)
    .await?;
    Ok(Data::list(rows))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MessagePatch {
    status: String,
}

pub async fn message_update(
    _: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    JsonBody(input): JsonBody<MessagePatch>,
) -> ApiResult<Data<Message>> {
    if !STATUSES.contains(&input.status.as_str()) {
        return Err(AppError::Validation("Status pesan tidak dikenal".into()));
    }
    let row = sqlx::query_as::<_, Message>(
        "UPDATE contact_messages SET status = $2 WHERE id = $1 RETURNING *",
    )
    .bind(id)
    .bind(input.status)
    .fetch_one(&state.db)
    .await?;
    Ok(Data::new(row))
}

pub async fn message_remove(
    _: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    let done = sqlx::query("DELETE FROM contact_messages WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;
    if done.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SocialLink {
    pub label: String,
    pub url: String,
}

#[derive(Serialize, Deserialize, sqlx::FromRow)]
#[serde(deny_unknown_fields)]
pub struct Settings {
    pub brand_name: String,
    pub availability_text: String,
    pub public_email: Option<String>,
    #[sqlx(json)]
    pub social_links: Vec<SocialLink>,
    pub footer_note: Option<String>,
    pub default_og_image_url: Option<String>,
}

pub async fn load_settings(state: &AppState) -> ApiResult<Option<Settings>> {
    Ok(sqlx::query_as::<_, Settings>(
        "SELECT brand_name, availability_text, public_email, social_links, footer_note, default_og_image_url
         FROM site_settings WHERE id = 1",
    )
    .fetch_optional(&state.db)
    .await?)
}

pub async fn settings(_: AuthUser, State(state): State<AppState>) -> ApiResult<Data<Settings>> {
    Ok(Data::new(
        load_settings(&state).await?.ok_or(AppError::NotFound)?,
    ))
}

pub async fn settings_update(
    _: AuthUser,
    State(state): State<AppState>,
    JsonBody(patch): JsonBody<Map<String, Value>>,
) -> ApiResult<Data<Settings>> {
    let current = load_settings(&state).await?.ok_or(AppError::NotFound)?;
    let mut merged = serde_json::to_value(current).map_err(anyhow::Error::from)?;
    if let Value::Object(map) = &mut merged {
        map.extend(patch);
    }
    let mut next: Settings =
        serde_json::from_value(merged).map_err(|e| AppError::Validation(e.to_string()))?;

    let blank = |v: Option<String>| v.map(|s| s.trim().to_owned()).filter(|s| !s.is_empty());
    next.public_email = blank(next.public_email);
    next.footer_note = blank(next.footer_note);
    next.default_og_image_url = blank(next.default_og_image_url);
    if next.brand_name.trim().is_empty() || next.availability_text.trim().is_empty() {
        return Err(AppError::Validation(
            "brand_name dan availability_text wajib diisi".into(),
        ));
    }
    if next
        .public_email
        .as_deref()
        .is_some_and(|e| !validator::ValidateEmail::validate_email(&e))
    {
        return Err(AppError::Validation("public_email tidak valid".into()));
    }
    if next.social_links.len() > 12
        || next
            .social_links
            .iter()
            .any(|l| l.label.trim().is_empty() || l.url.is_empty())
    {
        return Err(AppError::Validation(
            "social_links: label dan url wajib, maksimal 12".into(),
        ));
    }
    let links = serde_json::to_value(&next.social_links).map_err(anyhow::Error::from)?;
    guard::check_content(
        &serde_json::json!({ "links": links, "og_url": next.default_og_image_url }),
    )?;

    sqlx::query(
        "UPDATE site_settings SET brand_name=$1, availability_text=$2, public_email=$3, social_links=$4,
            footer_note=$5, default_og_image_url=$6, updated_at=NOW() WHERE id = 1",
    )
    .bind(&next.brand_name)
    .bind(&next.availability_text)
    .bind(&next.public_email)
    .bind(links)
    .bind(&next.footer_note)
    .bind(&next.default_og_image_url)
    .execute(&state.db)
    .await?;
    Ok(Data::new(next))
}
