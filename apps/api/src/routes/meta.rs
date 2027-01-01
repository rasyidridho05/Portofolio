//! Endpoint ringan `/api/v1/public/meta?path=...` untuk Cloudflare Pages Functions.
//! Mengembalikan metadata SEO + JSON-LD yang siap disuntikkan ke `<head>` HTML awal.
use axum::{
    extract::{Query, State},
    http::header,
    response::IntoResponse,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::{
    error::ApiResult,
    models::{Page, Project},
    response::Data,
    routes::{AppState, admin, projects::SELECT_PROJECT},
};

#[derive(Deserialize)]
pub struct MetaQuery {
    #[serde(default)]
    path: String,
}

#[derive(Serialize)]
pub struct EdgeMeta {
    pub found: bool,
    pub title: String,
    pub description: String,
    pub canonical_url: String,
    pub og_image_url: String,
    pub og_type: &'static str,
    pub noindex: bool,
    pub json_ld: Vec<Value>,
}

fn str_field(meta: &Value, key: &str) -> String {
    meta.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("")
        .to_owned()
}

fn bool_field(meta: &Value, key: &str) -> bool {
    meta.get(key).and_then(Value::as_bool).unwrap_or(false)
}

fn breadcrumbs(base: &str, items: &[(&str, &str)]) -> Value {
    json!({
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": items.iter().enumerate().map(|(i, (name, path))| json!({
            "@type": "ListItem",
            "position": i + 1,
            "name": name,
            "item": format!("{base}{path}"),
        })).collect::<Vec<_>>()
    })
}

fn normalize_path(raw: &str) -> String {
    let trimmed = raw.trim();
    let without_query = trimmed.split(['?', '#']).next().unwrap_or("/");
    let with_slash = if without_query.starts_with('/') {
        without_query
    } else {
        "/"
    };
    if with_slash.len() > 1 {
        with_slash.trim_end_matches('/').to_owned()
    } else {
        "/".to_owned()
    }
}

pub async fn meta(
    State(state): State<AppState>,
    Query(query): Query<MetaQuery>,
) -> ApiResult<impl IntoResponse> {
    let path = normalize_path(&query.path);
    let base = state.config.public_site_url.as_str();
    let settings = admin::load_settings(&state).await?;
    let brand = settings
        .as_ref()
        .map(|s| s.brand_name.as_str())
        .unwrap_or("Muhammad Rasyid Ridho");
    let default_desc = settings
        .as_ref()
        .map(|s| s.availability_text.as_str())
        .unwrap_or("Portfolio UI/UX Designer & Front-End Developer berbasis di Indonesia.");
    let default_og = settings
        .as_ref()
        .and_then(|s| s.default_og_image_url.as_deref())
        .unwrap_or("");

    let cache_header = [(
        header::CACHE_CONTROL,
        "public, max-age=60, stale-while-revalidate=300",
    )];

    // 1. Halaman detail proyek: /projects/{slug}
    if let Some(rest) = path.strip_prefix("/projects/")
        && !rest.is_empty()
        && !rest.contains('/')
    {
        let sql = format!("{SELECT_PROJECT} WHERE p.slug = $1 AND p.status = 'published'");
        if let Some(project) = sqlx::query_as::<_, Project>(sqlx::AssertSqlSafe(sql))
            .bind(rest)
            .fetch_optional(&state.db)
            .await?
        {
            let seo_title = str_field(&project.seo_meta, "title");
            let seo_desc = str_field(&project.seo_meta, "description");
            let seo_og = str_field(&project.seo_meta, "og_image_url");
            let seo_canonical = str_field(&project.seo_meta, "canonical_url");
            let canonical_path = format!("/projects/{}", project.slug);
            let canonical_url = if seo_canonical.is_empty() {
                format!("{base}{canonical_path}")
            } else {
                seo_canonical
            };
            let title = if seo_title.is_empty() {
                format!("{} — {brand}", project.title)
            } else {
                seo_title
            };
            let description = if !seo_desc.is_empty() {
                seo_desc
            } else if !project.summary.trim().is_empty() {
                project.summary.clone()
            } else {
                default_desc.to_owned()
            };
            let og_image_url = if !seo_og.is_empty() {
                seo_og
            } else {
                project
                    .thumbnail_url
                    .clone()
                    .unwrap_or_else(|| default_og.to_owned())
            };

            let mut work = json!({
                "@context": "https://schema.org",
                "@type": if project.repo_url.is_some() { "SoftwareSourceCode" } else { "CreativeWork" },
                "name": project.title,
                "url": canonical_url,
                "author": { "@type": "Person", "name": brand },
            });
            if !project.summary.trim().is_empty() {
                work["description"] = json!(project.summary);
            }
            if let Some(repo) = &project.repo_url {
                work["codeRepository"] = json!(repo);
            }
            if project.year > 0 {
                work["dateCreated"] = json!(project.year.to_string());
            }
            if !og_image_url.is_empty() {
                work["image"] = json!(og_image_url);
            }

            return Ok((
                cache_header,
                Data::new(EdgeMeta {
                    found: true,
                    title,
                    description,
                    canonical_url,
                    og_image_url,
                    og_type: "article",
                    noindex: bool_field(&project.seo_meta, "noindex"),
                    json_ld: vec![
                        work,
                        breadcrumbs(
                            base,
                            &[
                                ("Home", "/"),
                                ("Projects", "/projects"),
                                (&project.title, &canonical_path),
                            ],
                        ),
                    ],
                }),
            ));
        }
    }

    // 2. Beranda (`/`) atau halaman dinamis (`/{slug}`)
    let slug = if path == "/" {
        Some("home")
    } else {
        let s = path.trim_start_matches('/');
        (!s.is_empty() && !s.contains('/')).then_some(s)
    };

    if let Some(slug) = slug
        && let Some(page) = sqlx::query_as::<_, Page>(
            "SELECT * FROM pages WHERE slug = $1 AND status = 'published'",
        )
        .bind(slug)
        .fetch_optional(&state.db)
        .await?
    {
        let seo_title = str_field(&page.seo_meta, "title");
        let seo_desc = str_field(&page.seo_meta, "description");
        let seo_og = str_field(&page.seo_meta, "og_image_url");
        let seo_canonical = str_field(&page.seo_meta, "canonical_url");
        let is_home = page.slug == "home";
        let canonical_path = if is_home {
            "/".to_owned()
        } else {
            format!("/{}", page.slug)
        };
        let canonical_url = if seo_canonical.is_empty() {
            format!("{base}{canonical_path}")
        } else {
            seo_canonical
        };
        let title = if !seo_title.is_empty() {
            seo_title
        } else if is_home {
            format!("{brand} — UI/UX Designer & Front-End Developer")
        } else {
            format!("{} — {brand}", page.title)
        };
        let description = if !seo_desc.is_empty() {
            seo_desc
        } else if is_home {
            "Portfolio UI/UX Designer & Front-End Developer berbasis di Indonesia.".to_owned()
        } else {
            default_desc.to_owned()
        };
        let og_image_url = if !seo_og.is_empty() {
            seo_og
        } else {
            default_og.to_owned()
        };

        let json_ld = if is_home {
            let same_as: Vec<String> = settings
                .as_ref()
                .map(|s| s.social_links.iter().map(|l| l.url.clone()).collect())
                .unwrap_or_default();
            vec![
                json!({
                    "@context": "https://schema.org",
                    "@type": "Person",
                    "name": brand,
                    "url": format!("{base}/"),
                    "jobTitle": "UI/UX Designer & Front-End Developer",
                    "sameAs": same_as,
                }),
                json!({
                    "@context": "https://schema.org",
                    "@type": "WebSite",
                    "name": brand,
                    "url": format!("{base}/"),
                }),
            ]
        } else {
            vec![
                json!({
                    "@context": "https://schema.org",
                    "@type": "WebPage",
                    "name": page.title,
                    "url": canonical_url,
                }),
                breadcrumbs(base, &[("Home", "/"), (&page.title, &canonical_path)]),
            ]
        };

        return Ok((
            cache_header,
            Data::new(EdgeMeta {
                found: true,
                title,
                description,
                canonical_url,
                og_image_url,
                og_type: "website",
                noindex: bool_field(&page.seo_meta, "noindex"),
                json_ld,
            }),
        ));
    }

    // 3. Tidak ditemukan -> tetap kembalikan 200 dengan found=false dan noindex=true agar edge bisa menyuntikkan meta 404.
    Ok((
        cache_header,
        Data::new(EdgeMeta {
            found: false,
            title: format!("Halaman tidak ditemukan — {brand}"),
            description: "Halaman yang dicari tidak tersedia atau belum diterbitkan.".to_owned(),
            canonical_url: format!("{base}{path}"),
            og_image_url: default_og.to_owned(),
            og_type: "website",
            noindex: true,
            json_ld: vec![],
        }),
    ))
}
