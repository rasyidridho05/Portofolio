//! Skema `content_data` untuk tiap `block_type`. Field tak dikenal ditolak.
//! Frontend memakai bentuk yang sama di `apps/web/src/lib/blocks.ts`.
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::Value;
use uuid::Uuid;

use crate::{error::AppError, guard};

trait Check {
    fn check(&self) -> Result<(), &'static str> {
        Ok(())
    }
}

fn filled(value: &str, message: &'static str) -> Result<(), &'static str> {
    if value.trim().is_empty() {
        Err(message)
    } else {
        Ok(())
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Cta {
    label: String,
    href: String,
}

fn check_cta(cta: &Option<Cta>) -> Result<(), &'static str> {
    match cta {
        Some(c) => {
            filled(&c.label, "Label tombol wajib diisi")?;
            filled(&c.href, "Tautan tombol wajib diisi")
        }
        None => Ok(()),
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct RichText {
    #[serde(default)]
    heading: String,
    #[serde(default)]
    subheading: String,
    #[serde(default)]
    markdown: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    cta: Option<Cta>,
}
impl Check for RichText {
    fn check(&self) -> Result<(), &'static str> {
        check_cta(&self.cta)
    }
}

#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
enum BentoMode {
    Featured,
    ManualIds,
    #[default]
    All,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct BentoProjects {
    title: String,
    #[serde(default)]
    mode: BentoMode,
    #[serde(default)]
    project_ids: Vec<Uuid>,
    #[serde(default)]
    category: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    limit: Option<u8>,
    #[serde(default)]
    show_filter: bool,
}
impl Check for BentoProjects {
    fn check(&self) -> Result<(), &'static str> {
        if self.limit.is_some_and(|l| !(1..=50).contains(&l)) {
            return Err("limit harus 1-50");
        }
        filled(&self.title, "Judul wajib diisi")
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Capability {
    #[serde(default)]
    icon: String,
    title: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    tags: Vec<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct CapabilitiesGrid {
    title: String,
    #[serde(default)]
    items: Vec<Capability>,
}
impl Check for CapabilitiesGrid {
    fn check(&self) -> Result<(), &'static str> {
        filled(&self.title, "Judul wajib diisi")?;
        self.items
            .iter()
            .try_for_each(|i| filled(&i.title, "Judul kartu wajib diisi"))
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Experience {
    #[serde(default)]
    period: String,
    #[serde(default)]
    role: String,
    organization: String,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    url: String,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct ExperienceTimeline {
    title: String,
    #[serde(default)]
    items: Vec<Experience>,
}
impl Check for ExperienceTimeline {
    fn check(&self) -> Result<(), &'static str> {
        filled(&self.title, "Judul wajib diisi")?;
        self.items
            .iter()
            .try_for_each(|i| filled(&i.organization, "Organisasi wajib diisi"))
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Stat {
    label: String,
    value: String,
    #[serde(default)]
    suffix: String,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StatsRow {
    #[serde(default)]
    title: String,
    items: Vec<Stat>,
}
impl Check for StatsRow {
    fn check(&self) -> Result<(), &'static str> {
        if !(2..=4).contains(&self.items.len()) {
            return Err("stats_row membutuhkan 2-4 metrik");
        }
        self.items.iter().try_for_each(|i| {
            filled(&i.label, "Label metrik wajib diisi")?;
            filled(&i.value, "Angka metrik wajib diisi")
        })
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct TechGroup {
    name: String,
    #[serde(default)]
    items: Vec<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Certification {
    name: String,
    #[serde(default)]
    issuer: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    year: Option<u16>,
    #[serde(default)]
    url: String,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct TechCertGrid {
    title: String,
    #[serde(default)]
    groups: Vec<TechGroup>,
    #[serde(default)]
    certifications: Vec<Certification>,
}
impl Check for TechCertGrid {
    fn check(&self) -> Result<(), &'static str> {
        filled(&self.title, "Judul wajib diisi")?;
        self.groups
            .iter()
            .try_for_each(|g| filled(&g.name, "Nama grup wajib diisi"))?;
        self.certifications
            .iter()
            .try_for_each(|c| filled(&c.name, "Nama sertifikasi wajib diisi"))
    }
}

#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
enum MediaLayout {
    #[default]
    Full,
    TwoCol,
    Slider,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct MediaItem {
    url: String,
    alt: String,
    #[serde(default)]
    caption: String,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct MediaShowcase {
    #[serde(default)]
    title: String,
    #[serde(default)]
    layout: MediaLayout,
    #[serde(default)]
    items: Vec<MediaItem>,
}
impl Check for MediaShowcase {
    fn check(&self) -> Result<(), &'static str> {
        self.items.iter().try_for_each(|i| {
            filled(&i.url, "URL media wajib diisi")?;
            filled(&i.alt, "alt_text media wajib diisi")
        })
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Faq {
    question: String,
    answer: String,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct FaqAccordion {
    title: String,
    #[serde(default)]
    items: Vec<Faq>,
}
impl Check for FaqAccordion {
    fn check(&self) -> Result<(), &'static str> {
        filled(&self.title, "Judul wajib diisi")?;
        self.items.iter().try_for_each(|i| {
            filled(&i.question, "Pertanyaan wajib diisi")?;
            filled(&i.answer, "Jawaban wajib diisi")
        })
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct CtaBanner {
    headline: String,
    #[serde(default)]
    subtext: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    primary: Option<Cta>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    secondary: Option<Cta>,
}
impl Check for CtaBanner {
    fn check(&self) -> Result<(), &'static str> {
        filled(&self.headline, "Headline wajib diisi")?;
        check_cta(&self.primary)?;
        check_cta(&self.secondary)
    }
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Link {
    label: String,
    url: String,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct ContactForm {
    title: String,
    #[serde(default)]
    email: String,
    #[serde(default)]
    links: Vec<Link>,
    #[serde(default)]
    show_budget: bool,
    #[serde(default)]
    show_timeline: bool,
}
impl Check for ContactForm {
    fn check(&self) -> Result<(), &'static str> {
        filled(&self.title, "Judul wajib diisi")?;
        self.links
            .iter()
            .try_for_each(|l| filled(&l.label, "Label tautan wajib diisi"))
    }
}

fn parse<T: DeserializeOwned + Serialize + Check>(content: Value) -> Result<Value, String> {
    let typed: T = serde_json::from_value(content).map_err(|e| e.to_string())?;
    typed.check()?;
    serde_json::to_value(typed).map_err(|e| e.to_string())
}

/// Memvalidasi dan menormalkan `content_data` sesuai `block_type`.
pub fn validate_block(block_type: &str, content: Value) -> Result<Value, AppError> {
    guard::check_content(&content)?;
    let result = match block_type {
        "rich_text" => parse::<RichText>(content),
        "bento_projects" => parse::<BentoProjects>(content),
        "capabilities_grid" => parse::<CapabilitiesGrid>(content),
        "experience_timeline" => parse::<ExperienceTimeline>(content),
        "stats_row" => parse::<StatsRow>(content),
        "tech_cert_grid" => parse::<TechCertGrid>(content),
        "media_showcase" => parse::<MediaShowcase>(content),
        "faq_accordion" => parse::<FaqAccordion>(content),
        "cta_banner" => parse::<CtaBanner>(content),
        "contact_form" => parse::<ContactForm>(content),
        other => {
            return Err(AppError::Validation(format!(
                "block_type tidak dikenal: {other}"
            )));
        }
    };
    result.map_err(|e| AppError::Validation(format!("content_data {block_type}: {e}")))
}
