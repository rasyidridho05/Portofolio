use axum::{
    extract::{Path, State},
    http::StatusCode,
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use uuid::Uuid;

use crate::{
    auth::AuthUser,
    content::validate_block,
    error::{ApiResult, AppError},
    extract::JsonBody,
    guard,
    models::{BentoSize, ContentStatus, Project},
    response::Data,
    routes::AppState,
    seo,
};

/// Thumbnail dari Media Library diutamakan; URL manual sebagai cadangan.
pub const SELECT_PROJECT: &str =
    "SELECT p.id, p.title, p.slug, p.summary, p.category, p.role, p.year, p.tech_stack, p.bento_span,
            p.is_featured, p.featured_order, p.thumbnail_id, p.live_url, p.repo_url, p.case_study_blocks, p.seo_meta,
            p.status, p.updated_at,
            COALESCE(m.public_url, p.thumbnail_url) AS thumbnail_url,
            COALESCE(m.alt_text, NULLIF(p.thumbnail_alt, '')) AS thumbnail_alt
     FROM projects p LEFT JOIN media_assets m ON m.id = p.thumbnail_id";

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct CaseBlock {
    block_type: String,
    content_data: Value,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct ProjectInput {
    title: String,
    slug: String,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    category: String,
    #[serde(default)]
    role: String,
    /// 0 berarti belum diisi.
    #[serde(default)]
    year: i32,
    #[serde(default)]
    tech_stack: Vec<String>,
    #[serde(default = "medium")]
    bento_span: BentoSize,
    #[serde(default)]
    is_featured: bool,
    #[serde(default = "hundred")]
    featured_order: i32,
    #[serde(default)]
    thumbnail_id: Option<Uuid>,
    #[serde(default)]
    thumbnail_url: Option<String>,
    #[serde(default)]
    thumbnail_alt: Option<String>,
    #[serde(default)]
    live_url: Option<String>,
    #[serde(default)]
    repo_url: Option<String>,
    #[serde(default)]
    case_study_blocks: Vec<CaseBlock>,
    #[serde(default = "empty_object")]
    seo_meta: Value,
    #[serde(default = "draft")]
    status: ContentStatus,
}

fn medium() -> BentoSize {
    BentoSize::Medium
}
fn hundred() -> i32 {
    100
}
fn empty_object() -> Value {
    json!({})
}
fn draft() -> ContentStatus {
    ContentStatus::Draft
}

fn blank_to_none(value: Option<String>) -> Option<String> {
    value.filter(|v| !v.trim().is_empty())
}

impl ProjectInput {
    fn validated(mut self) -> ApiResult<Self> {
        let invalid = |m: &str| Err(AppError::Validation(m.into()));
        if self.title.trim().is_empty() || self.title.chars().count() > 120 {
            return invalid("Judul wajib 1-120 karakter");
        }
        guard::check_slug_format(&self.slug)?;
        if !["", "Web", "Mobile", "UI/UX", "AI & IoT"].contains(&self.category.as_str()) {
            return invalid("Kategori tidak dikenal");
        }
        if self.year != 0 && !(2000..=2100).contains(&self.year) {
            return invalid("Tahun tidak valid");
        }
        self.thumbnail_url = blank_to_none(self.thumbnail_url);
        self.live_url = blank_to_none(self.live_url);
        self.repo_url = blank_to_none(self.repo_url);
        self.thumbnail_alt = Some(self.thumbnail_alt.unwrap_or_default().trim().to_owned());
        if self.thumbnail_id.is_none()
            && self.thumbnail_url.is_some()
            && self.thumbnail_alt.as_deref() == Some("")
        {
            return invalid("alt_text thumbnail wajib diisi");
        }
        guard::check_content(&json!({
            "thumbnail_url": self.thumbnail_url, "live_url": self.live_url, "repo_url": self.repo_url
        }))?;
        for block in &mut self.case_study_blocks {
            guard::reject_locked_payload(Some(&block.block_type), None)?;
            block.content_data = validate_block(&block.block_type, block.content_data.take())?;
        }
        self.seo_meta = seo::validate(self.seo_meta.take())?;
        Ok(self)
    }
}

async fn fetch(state: &AppState, id: Uuid) -> ApiResult<Project> {
    let sql = format!("{SELECT_PROJECT} WHERE p.id = $1");
    Ok(sqlx::query_as::<_, Project>(sqlx::AssertSqlSafe(sql))
        .bind(id)
        .fetch_one(&state.db)
        .await?)
}

pub async fn list(_: AuthUser, State(state): State<AppState>) -> ApiResult<Data<Vec<Project>>> {
    let sql = format!("{SELECT_PROJECT} ORDER BY p.featured_order, p.title");
    let rows = sqlx::query_as::<_, Project>(sqlx::AssertSqlSafe(sql))
        .fetch_all(&state.db)
        .await?;
    Ok(Data::list(rows))
}

pub async fn detail(
    _: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> ApiResult<Data<Project>> {
    Ok(Data::new(fetch(&state, id).await?))
}

async fn save(state: &AppState, id: Option<Uuid>, p: ProjectInput) -> ApiResult<Uuid> {
    let sql = if id.is_some() {
        "UPDATE projects SET title=$2, slug=$3, summary=$4, category=$5, role=$6, year=$7, tech_stack=$8,
            bento_span=$9, is_featured=$10, featured_order=$11, thumbnail_id=$12, thumbnail_url=$13, thumbnail_alt=$14,
            live_url=$15, repo_url=$16, case_study_blocks=$17, seo_meta=$18, status=$19, updated_at=NOW()
         WHERE id=$1 RETURNING id"
    } else {
        "INSERT INTO projects (id, title, slug, summary, category, role, year, tech_stack, bento_span,
            is_featured, featured_order, thumbnail_id, thumbnail_url, thumbnail_alt, live_url, repo_url,
            case_study_blocks, seo_meta, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING id"
    };
    let blocks = serde_json::to_value(&p.case_study_blocks).map_err(anyhow::Error::from)?;
    Ok(sqlx::query_scalar(sql)
        .bind(id.unwrap_or_else(Uuid::new_v4))
        .bind(p.title)
        .bind(p.slug)
        .bind(p.summary)
        .bind(p.category)
        .bind(p.role)
        .bind(p.year)
        .bind(p.tech_stack)
        .bind(p.bento_span)
        .bind(p.is_featured)
        .bind(p.featured_order)
        .bind(p.thumbnail_id)
        .bind(p.thumbnail_url)
        .bind(p.thumbnail_alt.unwrap_or_default())
        .bind(p.live_url)
        .bind(p.repo_url)
        .bind(blocks)
        .bind(p.seo_meta)
        .bind(p.status)
        .fetch_one(&state.db)
        .await?)
}

fn parse(value: Value) -> ApiResult<ProjectInput> {
    serde_json::from_value::<ProjectInput>(value)
        .map_err(|e| AppError::Validation(e.to_string()))?
        .validated()
}

pub async fn create(
    _: AuthUser,
    State(state): State<AppState>,
    JsonBody(body): JsonBody<Value>,
) -> ApiResult<(StatusCode, Data<Project>)> {
    let id = save(&state, None, parse(body)?).await?;
    Ok((StatusCode::CREATED, Data::new(fetch(&state, id).await?)))
}

pub async fn update(
    _: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    JsonBody(patch): JsonBody<Map<String, Value>>,
) -> ApiResult<Data<Project>> {
    // Merge patch: field yang tidak dikirim dipertahankan.
    let sql = "SELECT to_jsonb(p) - 'id' - 'created_at' - 'updated_at' FROM projects p WHERE id = $1";
    let mut current: Map<String, Value> =
        sqlx::query_scalar::<_, sqlx::types::Json<Map<String, Value>>>(sql)
            .bind(id)
            .fetch_one(&state.db)
            .await?
            .0;
    current.extend(patch);
    save(&state, Some(id), parse(Value::Object(current))?).await?;
    Ok(Data::new(fetch(&state, id).await?))
}

pub async fn remove(
    _: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    let done = sqlx::query("DELETE FROM projects WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;
    if done.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}
