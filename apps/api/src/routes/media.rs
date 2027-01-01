//! Media Library: presign → upload langsung browser ke R2 → confirm metadata.
use std::{collections::BTreeMap, time::Duration};

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use uuid::Uuid;

use crate::{
    auth::AuthUser,
    error::{ApiResult, AppError},
    extract::JsonBody,
    response::Data,
    routes::AppState,
    storage::PutOptions,
};

const MB: i64 = 1024 * 1024;
pub const MAX_RASTER_BYTES: i64 = 10 * MB;
/// SVG berupa teks dan diperiksa penuh saat confirm, jadi batasnya lebih kecil.
pub const MAX_SVG_BYTES: i64 = MB;
const PRESIGN_TTL: Duration = Duration::from_secs(300);
/// Key berisi UUID acak sehingga isi objek tidak pernah berubah.
const OBJECT_CACHE_CONTROL: &str = "public, max-age=31536000, immutable";
/// Dibuka langsung di tab → diunduh, bukan dirender (skrip SVG tidak jalan).
/// Tidak berpengaruh pada `<img src>`.
const SVG_DISPOSITION: &str = "attachment";
const SVG: &str = "image/svg+xml";

const TYPES: [(&str, &str); 4] = [
    ("image/png", "png"),
    ("image/jpeg", "jpg"),
    ("image/webp", "webp"),
    (SVG, "svg"),
];

fn ext_for(mime: &str) -> Option<(&'static str, &'static str)> {
    TYPES.into_iter().find(|(m, _)| *m == mime)
}

fn mime_for_ext(ext: &str) -> Option<&'static str> {
    TYPES.into_iter().find(|(_, e)| *e == ext).map(|(m, _)| m)
}

fn max_bytes(mime: &str) -> i64 {
    if mime == SVG {
        MAX_SVG_BYTES
    } else {
        MAX_RASTER_BYTES
    }
}

/// Hanya menerima key buatan server: `uploads/YYYY/MM/{uuid}.{ext}`.
/// Mengembalikan MIME sesuai ekstensi.
pub fn parse_object_key(key: &str) -> Option<&'static str> {
    let mut parts = key.strip_prefix("uploads/")?.split('/');
    let (year, month, file) = (parts.next()?, parts.next()?, parts.next()?);
    let digits = |s: &str, n: usize| s.len() == n && s.bytes().all(|b| b.is_ascii_digit());
    if parts.next().is_some() || !digits(year, 4) || !digits(month, 2) {
        return None;
    }
    let (stem, ext) = file.split_once('.')?;
    let id = Uuid::try_parse(stem).ok()?;
    if id.hyphenated().to_string() != stem {
        return None;
    }
    mime_for_ext(ext)
}

/// Deteksi heuristik konten aktif di SVG. Bukan sanitizer lengkap: lapisan
/// utamanya tetap `Content-Disposition: attachment`, domain media terpisah,
/// dan upload khusus admin.
pub fn svg_is_unsafe(text: &str) -> bool {
    let lower = text.to_ascii_lowercase();
    const BLOCKED: [&str; 10] = [
        "<script",
        "javascript:",
        "vbscript:",
        "<foreignobject",
        "<iframe",
        "<embed",
        "<object",
        "<!entity",
        "data:text/html",
        "<handler",
    ];
    if BLOCKED.iter().any(|b| lower.contains(b)) {
        return true;
    }
    // Atribut event handler: onload=, onclick = , ...
    let b = lower.as_bytes();
    (1..b.len()).any(|i| {
        let boundary = b[i - 1].is_ascii_whitespace() || b[i - 1] == b'/';
        if !boundary || !b[i..].starts_with(b"on") {
            return false;
        }
        let name_end = i + 2 + b[i + 2..].iter().take_while(|c| c.is_ascii_alphabetic()).count();
        name_end > i + 2
            && b[name_end..]
                .iter()
                .find(|c| !c.is_ascii_whitespace())
                .is_some_and(|c| *c == b'=')
    })
}

/// Memastikan isi file sesuai MIME yang diklaim (magic bytes / isi SVG).
pub fn check_signature(mime: &str, bytes: &[u8]) -> Result<(), &'static str> {
    let ok = match mime {
        "image/png" => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
        "image/jpeg" => bytes.starts_with(&[0xFF, 0xD8, 0xFF]),
        "image/webp" => bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP",
        SVG => {
            let text = std::str::from_utf8(bytes).map_err(|_| "SVG harus berupa teks UTF-8")?;
            if svg_is_unsafe(text) {
                return Err("SVG berisi skrip, event handler, atau elemen aktif yang tidak diizinkan");
            }
            text.to_ascii_lowercase().contains("<svg")
        }
        _ => false,
    };
    if ok {
        Ok(())
    } else {
        Err("Isi file tidak sesuai dengan tipe gambarnya")
    }
}

fn require_storage(state: &AppState) -> ApiResult<()> {
    if state.storage.enabled() {
        Ok(())
    } else {
        Err(AppError::Unavailable(
            "Object storage (Cloudflare R2) belum dikonfigurasi di server",
        ))
    }
}

fn check_alt(alt: &str) -> ApiResult<&str> {
    let alt = alt.trim();
    if alt.is_empty() || alt.chars().count() > 300 {
        return Err(AppError::Validation("alt_text wajib 1-300 karakter".into()));
    }
    Ok(alt)
}

#[derive(Serialize, sqlx::FromRow)]
pub struct Media {
    id: Uuid,
    object_key: String,
    public_url: String,
    mime_type: String,
    size_bytes: i64,
    width: Option<i32>,
    height: Option<i32>,
    alt_text: String,
    created_at: DateTime<Utc>,
}

pub async fn list(_: AuthUser, State(state): State<AppState>) -> ApiResult<Data<Vec<Media>>> {
    let rows = sqlx::query_as::<_, Media>("SELECT * FROM media_assets ORDER BY created_at DESC")
        .fetch_all(&state.db)
        .await?;
    Ok(Data::list(rows))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PresignInput {
    mime_type: String,
    size_bytes: i64,
}

#[derive(Serialize)]
pub struct PresignOutput {
    upload_url: String,
    method: &'static str,
    /// Wajib dikirim persis saat PUT karena ikut ditandatangani.
    headers: BTreeMap<&'static str, &'static str>,
    object_key: String,
    public_url: String,
    expires_in: u64,
    max_bytes: i64,
}

pub async fn presign(
    _: AuthUser,
    State(state): State<AppState>,
    JsonBody(input): JsonBody<PresignInput>,
) -> ApiResult<Data<PresignOutput>> {
    require_storage(&state)?;
    let (mime, ext) = ext_for(input.mime_type.trim()).ok_or_else(|| {
        AppError::Validation("Tipe file tidak didukung. Gunakan PNG, JPEG, WebP, atau SVG".into())
    })?;
    let max = max_bytes(mime);
    if input.size_bytes <= 0 || input.size_bytes > max {
        return Err(AppError::Validation(format!(
            "Ukuran file harus 1 byte - {} MB",
            max / MB
        )));
    }
    let object_key = format!(
        "uploads/{}/{}.{ext}",
        Utc::now().format("%Y/%m"),
        Uuid::new_v4()
    );
    let disposition = (mime == SVG).then_some(SVG_DISPOSITION);
    let upload_url = state
        .storage
        .presign_put(
            &object_key,
            PutOptions {
                content_type: mime,
                cache_control: OBJECT_CACHE_CONTROL,
                content_disposition: disposition,
                ttl: PRESIGN_TTL,
            },
        )
        .await?;
    let mut headers = BTreeMap::from([
        ("Content-Type", mime),
        ("Cache-Control", OBJECT_CACHE_CONTROL),
    ]);
    if let Some(d) = disposition {
        headers.insert("Content-Disposition", d);
    }
    Ok(Data::new(PresignOutput {
        upload_url,
        method: "PUT",
        headers,
        public_url: state.storage.public_url(&object_key),
        object_key,
        expires_in: PRESIGN_TTL.as_secs(),
        max_bytes: max,
    }))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ConfirmInput {
    object_key: String,
    alt_text: String,
    #[serde(default)]
    width: Option<i32>,
    #[serde(default)]
    height: Option<i32>,
}

/// Memeriksa objek yang sudah diunggah. Objek yang tidak lolos langsung dihapus.
async fn verify_object(state: &AppState, key: &str, mime: &str) -> ApiResult<i64> {
    let info = state.storage.head(key).await?.ok_or_else(|| {
        AppError::Validation("File belum ada di storage. Ulangi upload.".into())
    })?;
    let declared = info
        .content_type
        .as_deref()
        .and_then(|c| c.split(';').next())
        .map(str::trim);
    let problem = if info.size <= 0 || info.size > max_bytes(mime) {
        Some("Ukuran file melebihi batas")
    } else if declared != Some(mime) {
        Some("Content-Type file tidak sesuai")
    } else {
        let limit = if mime == SVG { info.size as u64 } else { 16 };
        let head = state.storage.read_prefix(key, limit).await?;
        check_signature(mime, &head).err()
    };
    if let Some(message) = problem {
        if let Err(err) = state.storage.delete(key).await {
            tracing::warn!(key, error = %err, "gagal menghapus objek yang ditolak");
        }
        return Err(AppError::Validation(message.into()));
    }
    Ok(info.size)
}

pub async fn confirm(
    _: AuthUser,
    State(state): State<AppState>,
    JsonBody(input): JsonBody<ConfirmInput>,
) -> ApiResult<(StatusCode, Data<Media>)> {
    require_storage(&state)?;
    let alt = check_alt(&input.alt_text)?;
    let mime = parse_object_key(&input.object_key)
        .ok_or_else(|| AppError::Validation("object_key tidak valid".into()))?;
    let dims_ok = [input.width, input.height]
        .iter()
        .all(|d| d.is_none_or(|v| (1..=20_000).contains(&v)));
    if !dims_ok {
        return Err(AppError::Validation("width/height harus 1-20000".into()));
    }
    let size = verify_object(&state, &input.object_key, mime).await?;
    let row = sqlx::query_as::<_, Media>(
        "INSERT INTO media_assets (object_key, public_url, mime_type, size_bytes, width, height, alt_text)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (object_key) DO NOTHING
         RETURNING *",
    )
    .bind(&input.object_key)
    .bind(state.storage.public_url(&input.object_key))
    .bind(mime)
    .bind(size)
    .bind(input.width)
    .bind(input.height)
    .bind(alt)
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::Conflict("Aset ini sudah tersimpan"))?;
    Ok((StatusCode::CREATED, Data::new(row)))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DiscardInput {
    object_key: String,
}

/// Membuang file yang sudah diunggah tapi batal dikonfirmasi (tidak ada baris DB).
pub async fn discard(
    _: AuthUser,
    State(state): State<AppState>,
    JsonBody(input): JsonBody<DiscardInput>,
) -> ApiResult<StatusCode> {
    require_storage(&state)?;
    parse_object_key(&input.object_key)
        .ok_or_else(|| AppError::Validation("object_key tidak valid".into()))?;
    let saved: bool =
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM media_assets WHERE object_key = $1)")
            .bind(&input.object_key)
            .fetch_one(&state.db)
            .await?;
    if saved {
        return Err(AppError::Conflict(
            "Aset sudah tersimpan; hapus lewat Media Library",
        ));
    }
    state.storage.delete(&input.object_key).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MediaPatch {
    alt_text: String,
}

pub async fn update(
    _: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    JsonBody(input): JsonBody<MediaPatch>,
) -> ApiResult<Data<Media>> {
    let alt = check_alt(&input.alt_text)?;
    let row = sqlx::query_as::<_, Media>(
        "UPDATE media_assets SET alt_text = $2 WHERE id = $1 RETURNING *",
    )
    .bind(id)
    .bind(alt)
    .fetch_one(&state.db)
    .await?;
    Ok(Data::new(row))
}

#[derive(Serialize, sqlx::FromRow)]
pub struct Usage {
    kind: String,
    id: Option<Uuid>,
    title: String,
    field: String,
}

/// Semua tempat yang merujuk aset: `projects.thumbnail_id`/URL, `seo_meta.og_image_url`,
/// URL di dalam `content_data`/`case_study_blocks` (di kedalaman mana pun), dan OG default.
async fn find_usages(state: &AppState, id: Uuid, url: &str) -> ApiResult<Vec<Usage>> {
    Ok(sqlx::query_as::<_, Usage>(
        "SELECT 'project' AS kind, p.id, p.title, f.field
         FROM projects p
         CROSS JOIN LATERAL (VALUES
             ('thumbnail', p.thumbnail_id = $1 OR p.thumbnail_url = $2),
             ('seo_meta.og_image_url', p.seo_meta->>'og_image_url' = $2),
             ('case_study_blocks', jsonb_path_exists(p.case_study_blocks, '$.** ? (@ == $url)', jsonb_build_object('url', $2::text)))
         ) AS f(field, hit)
         WHERE f.hit
         UNION ALL
         SELECT 'page', pg.id, pg.title, 'seo_meta.og_image_url'
         FROM pages pg WHERE pg.seo_meta->>'og_image_url' = $2
         UNION ALL
         SELECT 'section', s.id, pg.title || ' › ' || s.label, 'content_data'
         FROM page_sections s JOIN pages pg ON pg.id = s.page_id
         WHERE jsonb_path_exists(s.content_data, '$.** ? (@ == $url)', jsonb_build_object('url', $2::text))
         UNION ALL
         SELECT 'settings', NULL::uuid, 'Site settings', 'default_og_image_url'
         FROM site_settings WHERE default_og_image_url = $2
         ORDER BY 1, 3",
    )
    .bind(id)
    .bind(url)
    .fetch_all(&state.db)
    .await?)
}

async fn url_of(state: &AppState, id: Uuid) -> ApiResult<(String, String)> {
    Ok(
        sqlx::query_as("SELECT object_key, public_url FROM media_assets WHERE id = $1")
            .bind(id)
            .fetch_one(&state.db)
            .await?,
    )
}

pub async fn usage(
    _: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> ApiResult<Data<Vec<Usage>>> {
    let (_, url) = url_of(&state, id).await?;
    Ok(Data::list(find_usages(&state, id, &url).await?))
}

#[derive(Deserialize)]
pub struct RemoveQuery {
    #[serde(default)]
    force: bool,
}

pub async fn remove(
    _: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Query(query): Query<RemoveQuery>,
) -> ApiResult<StatusCode> {
    let (key, url) = url_of(&state, id).await?;
    let usages = find_usages(&state, id, &url).await?;
    if !usages.is_empty() && !query.force {
        return Err(AppError::InUse {
            message: "Aset masih dipakai. Kirim ?force=true untuk tetap menghapus.",
            details: json!({ "usages": usages }),
        });
    }
    // Baris DB dihapus dalam transaksi yang baru di-commit setelah objek R2 terhapus,
    // sehingga kegagalan R2 tidak meninggalkan file yatim tanpa metadata.
    // `projects.thumbnail_id` otomatis menjadi NULL (ON DELETE SET NULL).
    let mut tx = state.db.begin().await?;
    sqlx::query("DELETE FROM media_assets WHERE id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    state.storage.delete(&key).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn object_keys_must_match_server_format() {
        let id = Uuid::new_v4();
        assert_eq!(
            parse_object_key(&format!("uploads/2027/01/{id}.png")),
            Some("image/png")
        );
        assert_eq!(
            parse_object_key(&format!("uploads/2027/01/{id}.svg")),
            Some(SVG)
        );
        for bad in [
            format!("uploads/2027/01/{id}.gif"),
            format!("uploads/2027/1/{id}.png"),
            format!("uploads/2027/01/x/{id}.png"),
            format!("other/2027/01/{id}.png"),
            format!("uploads/2027/01/{}.png", id.simple()),
            format!("uploads/2027/01/{}.png", id.hyphenated().to_string().to_uppercase()),
            "uploads/2027/01/../../etc.png".to_owned(),
        ] {
            assert_eq!(parse_object_key(&bad), None, "{bad}");
        }
    }

    #[test]
    fn svg_active_content_is_rejected() {
        let ok = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h10v10z" fill="#fff"/><use href="#a"/></svg>"##;
        assert!(check_signature(SVG, ok.as_bytes()).is_ok());
        for bad in [
            r#"<svg><script>alert(1)</script></svg>"#,
            r#"<svg onload="alert(1)"></svg>"#,
            r#"<svg><rect/ONCLICK = "x"></svg>"#,
            r#"<svg><a href="javascript:alert(1)"><text>x</text></a></svg>"#,
            r#"<svg><foreignObject><div/></foreignObject></svg>"#,
            r#"<!DOCTYPE svg [<!ENTITY x "y">]><svg/>"#,
        ] {
            assert!(check_signature(SVG, bad.as_bytes()).is_err(), "{bad}");
        }
        assert!(check_signature(SVG, b"<html></html>").is_err());
    }

    #[test]
    fn raster_magic_bytes() {
        assert!(check_signature("image/png", b"\x89PNG\r\n\x1a\n....").is_ok());
        assert!(check_signature("image/jpeg", &[0xFF, 0xD8, 0xFF, 0xE0]).is_ok());
        assert!(check_signature("image/webp", b"RIFF\0\0\0\0WEBPVP8 ").is_ok());
        assert!(check_signature("image/png", b"<html><script>").is_err());
        assert!(check_signature("image/webp", b"RIFF").is_err());
    }
}
