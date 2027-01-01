use std::collections::HashSet;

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
    content::validate_block,
    error::{ApiResult, AppError},
    extract::ValidJson,
    guard,
    models::Section,
    response::Data,
    routes::AppState,
};

#[derive(Deserialize, Validate)]
#[serde(deny_unknown_fields)]
pub struct NewSection {
    page_id: Uuid,
    block_type: String,
    #[validate(length(min = 1, max = 120))]
    label: String,
    is_visible: Option<bool>,
    is_locked: Option<bool>,
    content_data: Option<Value>,
}

// `block_type` diterima hanya agar upaya menjadikan blok sebagai hero dijawab 403.
#[derive(Deserialize, Validate)]
#[serde(deny_unknown_fields)]
pub struct SectionPatch {
    block_type: Option<String>,
    #[validate(length(min = 1, max = 120))]
    label: Option<String>,
    is_visible: Option<bool>,
    is_locked: Option<bool>,
    content_data: Option<Value>,
}

#[derive(Deserialize, Validate)]
#[serde(deny_unknown_fields)]
pub struct Reorder {
    #[validate(length(max = 200))]
    ids: Vec<Uuid>,
}

async fn find_unlocked(state: &AppState, id: Uuid) -> ApiResult<Section> {
    let section = sqlx::query_as::<_, Section>("SELECT * FROM page_sections WHERE id = $1")
        .bind(id)
        .fetch_one(&state.db)
        .await?;
    if section.is_locked || guard::is_hero(&section.block_type) {
        return Err(AppError::Forbidden(guard::HERO_LOCKED));
    }
    Ok(section)
}

pub async fn create(
    _: AuthUser,
    State(state): State<AppState>,
    ValidJson(input): ValidJson<NewSection>,
) -> ApiResult<(StatusCode, Data<Section>)> {
    guard::reject_locked_payload(Some(&input.block_type), input.is_locked)?;
    let content = validate_block(
        &input.block_type,
        input.content_data.unwrap_or_else(|| json!({})),
    )?;

    // SELECT dari pages: halaman yang tidak ada menghasilkan 404, bukan error foreign key.
    let section = sqlx::query_as::<_, Section>(
        "INSERT INTO page_sections (page_id, block_type, label, sort_order, is_visible, content_data)
         SELECT p.id, $2, $3,
                COALESCE((SELECT MAX(sort_order) FROM page_sections WHERE page_id = p.id), 0) + 1,
                $4, $5
         FROM pages p WHERE p.id = $1
         RETURNING *",
    )
    .bind(input.page_id)
    .bind(input.block_type)
    .bind(input.label)
    .bind(input.is_visible.unwrap_or(true))
    .bind(content)
    .fetch_one(&state.db)
    .await?;
    Ok((StatusCode::CREATED, Data::new(section)))
}

pub async fn update(
    _: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    ValidJson(input): ValidJson<SectionPatch>,
) -> ApiResult<Data<Section>> {
    let current = find_unlocked(&state, id).await?;
    guard::reject_locked_payload(input.block_type.as_deref(), input.is_locked)?;
    // Validasi pasangan tipe + konten yang akan tersimpan.
    let content = if input.block_type.is_some() || input.content_data.is_some() {
        let block_type = input.block_type.as_deref().unwrap_or(&current.block_type);
        Some(validate_block(
            block_type,
            input.content_data.unwrap_or(current.content_data),
        )?)
    } else {
        None
    };
    let section = sqlx::query_as::<_, Section>(
        "UPDATE page_sections SET
            block_type = COALESCE($2, block_type), label = COALESCE($3, label),
            is_visible = COALESCE($4, is_visible), content_data = COALESCE($5, content_data),
            updated_at = NOW()
         WHERE id = $1 AND NOT is_locked RETURNING *",
    )
    .bind(id)
    .bind(input.block_type)
    .bind(input.label)
    .bind(input.is_visible)
    .bind(content)
    .fetch_one(&state.db)
    .await?;
    Ok(Data::new(section))
}

pub async fn remove(
    _: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    find_unlocked(&state, id).await?;
    sqlx::query("DELETE FROM page_sections WHERE id = $1 AND NOT is_locked")
        .bind(id)
        .execute(&state.db)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

/// `ids` harus berisi semua section tidak terkunci milik halaman, dalam urutan baru.
pub async fn reorder(
    _: AuthUser,
    State(state): State<AppState>,
    Path(page_id): Path<Uuid>,
    ValidJson(input): ValidJson<Reorder>,
) -> ApiResult<StatusCode> {
    let mut tx = state.db.begin().await?;
    let rows: Vec<(Uuid, bool)> =
        sqlx::query_as("SELECT id, is_locked FROM page_sections WHERE page_id = $1 FOR UPDATE")
            .bind(page_id)
            .fetch_all(&mut *tx)
            .await?;
    if rows
        .iter()
        .any(|(id, locked)| *locked && input.ids.contains(id))
    {
        return Err(AppError::Forbidden(guard::HERO_LOCKED));
    }
    let expected: HashSet<Uuid> = rows.iter().filter(|(_, l)| !l).map(|(id, _)| *id).collect();
    let given: HashSet<Uuid> = input.ids.iter().copied().collect();
    if given.len() != input.ids.len() || given != expected {
        return Err(AppError::BadRequest(
            "Daftar section tidak cocok dengan isi halaman".into(),
        ));
    }
    sqlx::query(
        "UPDATE page_sections s SET sort_order = o.position, updated_at = NOW()
         FROM UNNEST($1::uuid[]) WITH ORDINALITY AS o(id, position)
         WHERE s.id = o.id",
    )
    .bind(&input.ids)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
