use anyhow::{Context, Result, bail};
use axum::http::{HeaderName, HeaderValue};
use axum_extra::extract::cookie::SameSite;

#[derive(Clone)]
pub struct Config {
    pub jwt_secret: String,
    pub cors_origins: Vec<HeaderValue>,
    pub cookie_domain: Option<String>,
    pub cookie_secure: bool,
    pub cookie_same_site: SameSite,
    pub client_ip_header: Option<HeaderName>,
    /// Tanpa garis miring di akhir.
    pub public_site_url: String,
    /// `None`: upload media nonaktif (dev lokal tanpa R2).
    pub r2: Option<R2Config>,
}

#[derive(Clone)]
pub struct R2Config {
    pub account_id: String,
    pub access_key_id: String,
    pub secret_access_key: String,
    pub bucket: String,
    /// Domain publik bucket (custom domain atau r2.dev), tanpa garis miring di akhir.
    pub public_base_url: String,
}

const R2_VARS: [&str; 5] = [
    "R2_ACCOUNT_ID",
    "R2_ACCESS_KEY_ID",
    "R2_SECRET_ACCESS_KEY",
    "R2_BUCKET_NAME",
    "R2_PUBLIC_BASE_URL",
];

/// Semua variabel R2 diisi, atau semuanya kosong.
fn r2_from_env() -> Result<Option<R2Config>> {
    let values = R2_VARS.map(var);
    let missing: Vec<&str> = R2_VARS
        .iter()
        .zip(&values)
        .filter(|(_, v)| v.is_none())
        .map(|(name, _)| *name)
        .collect();
    if missing.len() == R2_VARS.len() {
        return Ok(None);
    }
    if !missing.is_empty() {
        bail!("Konfigurasi R2 belum lengkap, isi juga: {}", missing.join(", "));
    }
    let [Some(account_id), Some(access_key_id), Some(secret_access_key), Some(bucket), Some(base)] =
        values
    else {
        unreachable!("semua variabel R2 sudah dicek terisi");
    };
    let public_base_url = base.trim().trim_end_matches('/').to_owned();
    if !(public_base_url.starts_with("https://") || public_base_url.starts_with("http://")) {
        bail!("R2_PUBLIC_BASE_URL harus diawali https://");
    }
    if !account_id.bytes().all(|b| b.is_ascii_alphanumeric()) {
        bail!("R2_ACCOUNT_ID hanya berisi huruf dan angka");
    }
    Ok(Some(R2Config {
        account_id,
        access_key_id,
        secret_access_key,
        bucket,
        public_base_url,
    }))
}

fn var(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|v| !v.trim().is_empty())
}

impl Config {
    pub fn from_env() -> Result<Self> {
        let jwt_secret = var("JWT_SECRET").context("JWT_SECRET belum diisi")?;
        if jwt_secret.len() < 32 {
            bail!("JWT_SECRET minimal 32 karakter");
        }
        let cors_origins = var("CORS_ORIGINS")
            .context("CORS_ORIGINS belum diisi")?
            .split(',')
            .map(|o| o.trim().trim_end_matches('/'))
            .map(|o| {
                if o == "*" {
                    bail!("CORS_ORIGINS tidak boleh '*' karena memakai cookie");
                }
                o.parse::<HeaderValue>().context("CORS_ORIGINS tidak valid")
            })
            .collect::<Result<Vec<_>>>()?;
        let cookie_secure = var("COOKIE_SECURE").is_none_or(|v| v != "false");
        let cookie_same_site = match var("COOKIE_SAMESITE").as_deref() {
            None | Some("lax") => SameSite::Lax,
            Some("strict") => SameSite::Strict,
            Some("none") if cookie_secure => SameSite::None,
            Some("none") => bail!("COOKIE_SAMESITE=none wajib COOKIE_SECURE=true"),
            Some(other) => bail!("COOKIE_SAMESITE tidak dikenal: {other}"),
        };
        let client_ip_header = var("CLIENT_IP_HEADER")
            .map(|h| h.parse::<HeaderName>())
            .transpose()
            .context("CLIENT_IP_HEADER tidak valid")?;
        let public_site_url = var("PUBLIC_SITE_URL")
            .context("PUBLIC_SITE_URL belum diisi")?
            .trim_end_matches('/')
            .to_owned();
        Ok(Self {
            jwt_secret,
            cors_origins,
            cookie_domain: var("COOKIE_DOMAIN"),
            cookie_secure,
            cookie_same_site,
            client_ip_header,
            public_site_url,
            r2: r2_from_env()?,
        })
    }
}
