use chrono::{DateTime, SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{error::AppError, guard};

#[derive(Serialize, Deserialize, Default)]
#[serde(deny_unknown_fields)]
struct SeoMeta {
    #[serde(default)]
    title: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    og_image_url: String,
    #[serde(default)]
    canonical_url: String,
    #[serde(default)]
    noindex: bool,
}

pub fn validate(value: Value) -> Result<Value, AppError> {
    guard::check_content(&value)?;
    let meta: SeoMeta = serde_json::from_value(value)
        .map_err(|e| AppError::Validation(format!("seo_meta: {e}")))?;
    if meta.title.chars().count() > 120 || meta.description.chars().count() > 320 {
        return Err(AppError::Validation("seo_meta terlalu panjang".into()));
    }
    serde_json::to_value(meta).map_err(|e| AppError::Internal(e.into()))
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

pub fn sitemap(base: &str, entries: &[(String, DateTime<Utc>)]) -> String {
    let urls: String = entries
        .iter()
        .map(|(path, updated)| {
            format!(
                "  <url><loc>{}</loc><lastmod>{}</lastmod></url>\n",
                escape(&format!("{base}{path}")),
                updated.to_rfc3339_opts(SecondsFormat::Secs, true)
            )
        })
        .collect();
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n{urls}</urlset>\n"
    )
}

pub fn robots(base: &str) -> String {
    format!(
        "User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /login\nDisallow: /api\n\nSitemap: {base}/sitemap.xml\n"
    )
}
