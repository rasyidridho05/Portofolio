//! Object storage untuk Media Library.
//!
//! Browser mengunggah file langsung ke Cloudflare R2 memakai presigned PUT URL,
//! jadi isi file tidak pernah lewat memori API. API hanya menandatangani URL,
//! memverifikasi objek (HEAD + beberapa byte awal), dan menghapusnya.
use std::{future::Future, pin::Pin, time::Duration};

use anyhow::{Context, anyhow};
use aws_sdk_s3::{
    Client,
    config::{
        BehaviorVersion, Credentials, Region, RequestChecksumCalculation,
        ResponseChecksumValidation,
    },
    error::DisplayErrorContext,
    presigning::PresigningConfig,
};

use crate::config::R2Config;

pub type StorageFuture<'a, T> = Pin<Box<dyn Future<Output = anyhow::Result<T>> + Send + 'a>>;

/// Header yang ikut ditandatangani dan wajib dikirim ulang oleh browser saat PUT.
pub struct PutOptions<'a> {
    pub content_type: &'a str,
    pub cache_control: &'a str,
    pub content_disposition: Option<&'a str>,
    pub ttl: Duration,
}

pub struct ObjectInfo {
    pub size: i64,
    pub content_type: Option<String>,
}

pub trait MediaStorage: Send + Sync {
    /// `false` berarti kredensial R2 belum diisi; endpoint upload membalas 503.
    fn enabled(&self) -> bool {
        true
    }
    fn public_url(&self, object_key: &str) -> String;
    fn presign_put<'a>(
        &'a self,
        object_key: &'a str,
        options: PutOptions<'a>,
    ) -> StorageFuture<'a, String>;
    /// `None` jika objek belum ada.
    fn head<'a>(&'a self, object_key: &'a str) -> StorageFuture<'a, Option<ObjectInfo>>;
    /// Membaca paling banyak `max_bytes` byte pertama objek.
    fn read_prefix<'a>(&'a self, object_key: &'a str, max_bytes: u64)
    -> StorageFuture<'a, Vec<u8>>;
    fn delete<'a>(&'a self, object_key: &'a str) -> StorageFuture<'a, ()>;
}

pub struct DisabledStorage;

impl MediaStorage for DisabledStorage {
    fn enabled(&self) -> bool {
        false
    }

    fn public_url(&self, object_key: &str) -> String {
        format!("/{object_key}")
    }

    fn presign_put<'a>(&'a self, _: &'a str, _: PutOptions<'a>) -> StorageFuture<'a, String> {
        Box::pin(async { anyhow::bail!("Object storage belum dikonfigurasi") })
    }

    fn head<'a>(&'a self, _: &'a str) -> StorageFuture<'a, Option<ObjectInfo>> {
        Box::pin(async { anyhow::bail!("Object storage belum dikonfigurasi") })
    }

    fn read_prefix<'a>(&'a self, _: &'a str, _: u64) -> StorageFuture<'a, Vec<u8>> {
        Box::pin(async { anyhow::bail!("Object storage belum dikonfigurasi") })
    }

    fn delete<'a>(&'a self, object_key: &'a str) -> StorageFuture<'a, ()> {
        tracing::warn!(object_key, "object storage nonaktif: objek tidak dihapus");
        Box::pin(async { Ok(()) })
    }
}

/// Cloudflare R2 lewat endpoint S3-compatible.
pub struct R2Storage {
    client: Client,
    bucket: String,
    public_base_url: String,
}

impl R2Storage {
    pub fn new(cfg: &R2Config) -> Self {
        let conf = aws_sdk_s3::Config::builder()
            .behavior_version(BehaviorVersion::latest())
            .region(Region::new("auto"))
            .endpoint_url(format!("https://{}.r2.cloudflarestorage.com", cfg.account_id))
            .credentials_provider(Credentials::new(
                &cfg.access_key_id,
                &cfg.secret_access_key,
                None,
                None,
                "r2-static",
            ))
            .force_path_style(true)
            // Tanpa ini SDK menambahkan checksum CRC ke presigned URL, yang tidak
            // bisa dihitung browser sehingga upload gagal.
            .request_checksum_calculation(RequestChecksumCalculation::WhenRequired)
            .response_checksum_validation(ResponseChecksumValidation::WhenRequired)
            .build();
        Self {
            client: Client::from_conf(conf),
            bucket: cfg.bucket.clone(),
            public_base_url: cfg.public_base_url.clone(),
        }
    }
}

fn sdk_error(action: &str, err: impl std::error::Error) -> anyhow::Error {
    anyhow!("R2 {action}: {}", DisplayErrorContext(err))
}

impl MediaStorage for R2Storage {
    fn public_url(&self, object_key: &str) -> String {
        format!("{}/{object_key}", self.public_base_url)
    }

    fn presign_put<'a>(
        &'a self,
        object_key: &'a str,
        options: PutOptions<'a>,
    ) -> StorageFuture<'a, String> {
        Box::pin(async move {
            let presigning = PresigningConfig::expires_in(options.ttl)
                .context("TTL presigned URL tidak valid")?;
            let request = self
                .client
                .put_object()
                .bucket(&self.bucket)
                .key(object_key)
                .content_type(options.content_type)
                .cache_control(options.cache_control)
                .set_content_disposition(options.content_disposition.map(str::to_owned));
            let presigned = request
                .presigned(presigning)
                .await
                .map_err(|e| sdk_error("presign put_object", e))?;
            Ok(presigned.uri().to_owned())
        })
    }

    fn head<'a>(&'a self, object_key: &'a str) -> StorageFuture<'a, Option<ObjectInfo>> {
        Box::pin(async move {
            let result = self
                .client
                .head_object()
                .bucket(&self.bucket)
                .key(object_key)
                .send()
                .await;
            match result {
                Ok(out) => Ok(Some(ObjectInfo {
                    size: out.content_length().unwrap_or(0),
                    content_type: out.content_type().map(str::to_owned),
                })),
                Err(err) if err.as_service_error().is_some_and(|e| e.is_not_found()) => Ok(None),
                Err(err) => Err(sdk_error("head_object", err)),
            }
        })
    }

    fn read_prefix<'a>(
        &'a self,
        object_key: &'a str,
        max_bytes: u64,
    ) -> StorageFuture<'a, Vec<u8>> {
        Box::pin(async move {
            let out = self
                .client
                .get_object()
                .bucket(&self.bucket)
                .key(object_key)
                .range(format!("bytes=0-{}", max_bytes.max(1) - 1))
                .send()
                .await
                .map_err(|e| sdk_error("get_object", e))?;
            let bytes = out
                .body
                .collect()
                .await
                .context("R2 get_object: gagal membaca body")?
                .into_bytes();
            Ok(bytes.to_vec())
        })
    }

    fn delete<'a>(&'a self, object_key: &'a str) -> StorageFuture<'a, ()> {
        Box::pin(async move {
            self.client
                .delete_object()
                .bucket(&self.bucket)
                .key(object_key)
                .send()
                .await
                .map_err(|e| sdk_error("delete_object", e))?;
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn storage() -> R2Storage {
        R2Storage::new(&R2Config {
            account_id: "0123456789abcdef".into(),
            access_key_id: "AKIDEXAMPLE".into(),
            secret_access_key: "secret-example".into(),
            bucket: "portfolio-media".into(),
            public_base_url: "https://media.example.dev".into(),
        })
    }

    /// Penandatanganan berjalan lokal tanpa jaringan.
    #[tokio::test]
    async fn presigned_put_targets_r2_and_signs_headers() {
        let s = storage();
        let url = s
            .presign_put(
                "uploads/2027/01/a.png",
                PutOptions {
                    content_type: "image/png",
                    cache_control: "public, max-age=31536000, immutable",
                    content_disposition: None,
                    ttl: Duration::from_secs(300),
                },
            )
            .await
            .unwrap();
        assert!(
            url.starts_with(
                "https://0123456789abcdef.r2.cloudflarestorage.com/portfolio-media/uploads/2027/01/a.png?"
            ),
            "{url}"
        );
        assert!(url.contains("X-Amz-Expires=300"), "{url}");
        assert!(url.contains("X-Amz-Signature="), "{url}");
        let signed = url
            .split('&')
            .find(|p| p.starts_with("X-Amz-SignedHeaders="))
            .unwrap();
        assert!(signed.contains("content-type"), "{signed}");
        assert!(signed.contains("cache-control"), "{signed}");
        assert!(!url.to_ascii_lowercase().contains("checksum"), "{url}");
        assert_eq!(
            s.public_url("uploads/2027/01/a.png"),
            "https://media.example.dev/uploads/2027/01/a.png"
        );
    }
}
