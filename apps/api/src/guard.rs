//! Aturan proteksi yang dipakai semua route mutasi.
use serde_json::Value;

use crate::error::AppError;

pub const RESERVED_SLUGS: [&str; 7] = [
    "admin",
    "api",
    "login",
    "projects",
    "assets",
    "sitemap.xml",
    "robots.txt",
];

pub const HERO_LOCKED: &str = "Hero Section terkunci dan tidak dapat dimodifikasi";
pub const SYSTEM_PAGE: &str =
    "Halaman sistem tidak dapat dihapus, diganti slug, atau disembunyikan";

pub fn is_hero(block_type: &str) -> bool {
    block_type.trim().eq_ignore_ascii_case("hero")
}

/// Dipakai untuk payload dari klien: upaya membuat hero/baris terkunci selalu 403.
pub fn reject_locked_payload(
    block_type: Option<&str>,
    is_locked: Option<bool>,
) -> Result<(), AppError> {
    if block_type.is_some_and(is_hero) || is_locked == Some(true) {
        return Err(AppError::Forbidden(HERO_LOCKED));
    }
    Ok(())
}

pub fn check_slug(slug: &str) -> Result<(), AppError> {
    if RESERVED_SLUGS.contains(&slug) {
        return Err(AppError::Validation(format!(
            "Slug '{slug}' dipakai sistem"
        )));
    }
    check_slug_format(slug)
}

pub fn check_slug_format(slug: &str) -> Result<(), AppError> {
    let valid = (1..=64).contains(&slug.len())
        && slug.split('-').all(|part| {
            !part.is_empty()
                && part
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
        });
    if valid {
        Ok(())
    } else {
        Err(AppError::Validation(
            "Slug hanya boleh huruf kecil, angka, dan tanda hubung".into(),
        ))
    }
}

fn safe_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    // Browser membuang tab/newline dan membaca '\' sebagai '/'.
    if url.chars().any(|c| c.is_control() || c == '\\') {
        return false;
    }
    url.is_empty()
        || url.starts_with('#')
        || (url.starts_with('/') && !url.starts_with("//"))
        || ["https://", "http://", "mailto:"]
            .iter()
            .any(|p| lower.starts_with(p))
}

fn check_urls(value: &Value) -> Result<(), AppError> {
    match value {
        Value::Object(map) => {
            for (key, child) in map {
                let key = key.to_ascii_lowercase();
                let is_link = key.ends_with("url") || key.ends_with("href");
                if is_link && child.as_str().is_some_and(|url| !safe_url(url)) {
                    return Err(AppError::Validation(format!(
                        "URL tidak diizinkan pada '{key}'"
                    )));
                }
                check_urls(child)?;
            }
            Ok(())
        }
        Value::Array(items) => items.iter().try_for_each(check_urls),
        _ => Ok(()),
    }
}

pub fn check_content(content: &Value) -> Result<(), AppError> {
    if !content.is_object() {
        return Err(AppError::Validation(
            "content_data harus berupa objek".into(),
        ));
    }
    check_urls(content)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn slug_rules() {
        assert!(check_slug("speaking-2027").is_ok());
        for bad in [
            "admin",
            "projects",
            "robots.txt",
            "",
            "A",
            "a--b",
            "-a",
            "a/b",
        ] {
            assert!(check_slug(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn url_rules() {
        assert!(
            check_content(&json!({"cta": {"href": "/contact"}, "url": "https://x.dev"})).is_ok()
        );
        for bad in [
            "javascript:alert(1)",
            "JAVASCRIPT:x",
            "//evil.tld",
            "/\\evil.tld",
            "data:text/html,x",
        ] {
            assert!(
                check_content(&json!({"items": [{"liveUrl": bad}]})).is_err(),
                "{bad}"
            );
        }
    }
}
