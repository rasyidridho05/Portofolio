use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(type_name = "content_status", rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum ContentStatus {
    Draft,
    Published,
    Archived,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, sqlx::Type)]
#[sqlx(type_name = "bento_size", rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum BentoSize {
    Small,
    Medium,
    Large,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct Page {
    pub id: Uuid,
    pub title: String,
    pub slug: String,
    pub status: ContentStatus,
    pub is_system_page: bool,
    pub show_in_nav: bool,
    pub show_in_footer: bool,
    pub nav_order: i32,
    pub seo_meta: Value,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct Section {
    pub id: Uuid,
    pub page_id: Uuid,
    pub block_type: String,
    pub label: String,
    pub sort_order: i32,
    pub is_visible: bool,
    pub is_locked: bool,
    pub content_data: Value,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct Project {
    pub id: Uuid,
    pub title: String,
    pub slug: String,
    pub summary: String,
    pub category: String,
    pub role: String,
    pub year: i32,
    pub tech_stack: Vec<String>,
    pub bento_span: BentoSize,
    pub is_featured: bool,
    pub featured_order: i32,
    pub thumbnail_id: Option<Uuid>,
    pub thumbnail_url: Option<String>,
    pub thumbnail_alt: Option<String>,
    pub live_url: Option<String>,
    pub repo_url: Option<String>,
    pub case_study_blocks: Value,
    pub seo_meta: Value,
    pub status: ContentStatus,
    pub updated_at: DateTime<Utc>,
}
