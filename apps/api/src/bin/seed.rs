//! Membuat admin, halaman sistem, dan draft konten awal. Aman dijalankan berulang:
//! konten yang sudah ada tidak ditimpa; hanya password dan nama admin diperbarui.
use anyhow::{Context, bail};
use api::{auth::hash_password, content::validate_block};
use serde_json::{Value, json};
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

async fn home_page(tx: &mut Transaction<'_, Postgres>) -> sqlx::Result<Option<Uuid>> {
    sqlx::query_scalar(
        "INSERT INTO pages (title, slug, status, is_system_page, show_in_nav, nav_order)
         VALUES ('Home', 'home', 'published', TRUE, TRUE, 1)
         ON CONFLICT (slug) DO NOTHING RETURNING id",
    )
    .fetch_optional(&mut **tx)
    .await
}

async fn projects_page(tx: &mut Transaction<'_, Postgres>) -> sqlx::Result<Option<Uuid>> {
    sqlx::query_scalar(
        "INSERT INTO pages (title, slug, status, is_system_page, show_in_nav, nav_order)
         VALUES ('Projects', 'projects', 'published', TRUE, TRUE, 10)
         ON CONFLICT (slug) DO NOTHING RETURNING id",
    )
    .fetch_optional(&mut **tx)
    .await
}

// Field kosong dan year 0 berarti belum diketahui; frontend menyembunyikannya.
struct Seed {
    title: &'static str,
    slug: &'static str,
    summary: &'static str,
    category: &'static str,
    year: i32,
    tech: &'static [&'static str],
    span: &'static str,
    featured: bool,
}

const fn blank(
    title: &'static str,
    slug: &'static str,
    span: &'static str,
    featured: bool,
) -> Seed {
    Seed {
        title,
        slug,
        summary: "",
        category: "",
        year: 0,
        tech: &[],
        span,
        featured,
    }
}

const PROJECTS: [Seed; 8] = [
    blank("PROTECXA", "protecxa", "large", true),
    blank("Miraii Edu", "miraii-edu", "medium", true),
    Seed {
        summary: "Sistem informasi terpadu, diimplementasikan sebagai aplikasi Flutter responsif dari desain Figma.",
        category: "Mobile",
        tech: &["Flutter", "Riverpod", "Dio"],
        ..blank(
            "Makromedia Information System",
            "makromedia-information-system",
            "medium",
            true,
        )
    },
    blank("SAPA Posyandu", "sapa-posyandu", "small", true),
    Seed {
        year: 2025,
        ..blank(
            "Bank Indonesia CBFEST 2025",
            "bank-indonesia-cbfest-2025",
            "small",
            true,
        )
    },
    blank("SIMANIS ERP", "simanis-erp", "small", true),
    Seed {
        summary: "Katalog merchandise dengan pemesanan via WhatsApp dan dashboard admin.",
        category: "Web",
        tech: &[
            "Next.js",
            "TypeScript",
            "Tailwind CSS",
            "Prisma",
            "Supabase",
            "Framer Motion",
        ],
        ..blank("secraft", "secraft", "medium", false)
    },
    blank("Zetech", "zetech", "medium", false),
];

async fn section(
    tx: &mut Transaction<'_, Postgres>,
    page: Uuid,
    order: i32,
    block_type: &str,
    label: &str,
    content: Value,
) -> sqlx::Result<()> {
    sqlx::query(
        "INSERT INTO page_sections (page_id, block_type, label, sort_order, is_locked, content_data)
         VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(page)
    .bind(block_type)
    .bind(label)
    .bind(order)
    .bind(block_type == "hero")
    .bind(content)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();
    let env = |n: &str| {
        std::env::var(n)
            .ok()
            .filter(|v| !v.is_empty())
            .with_context(|| format!("{n} belum diisi"))
    };
    let email = env("ADMIN_EMAIL")?.trim().to_lowercase();
    let password = env("ADMIN_PASSWORD")?;
    let name = env("ADMIN_NAME")?;
    if password.chars().count() < 12 {
        bail!("ADMIN_PASSWORD minimal 12 karakter");
    }

    let db = PgPool::connect(&env("DATABASE_URL")?).await?;
    sqlx::migrate!().run(&db).await?;
    let mut tx = db.begin().await?;

    sqlx::query(
        "INSERT INTO users (email, password_hash, full_name) VALUES ($1, $2, $3)
         ON CONFLICT (email) DO UPDATE SET
            password_hash = EXCLUDED.password_hash, full_name = EXCLUDED.full_name, updated_at = NOW()",
    )
    .bind(&email)
    .bind(hash_password(&password)?)
    .bind(&name)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO site_settings (id, brand_name, availability_text, public_email, social_links, footer_note)
         VALUES (1, 'Muhammad Rasyid Ridho', 'Available for Freelance & Collaboration', $1, '[]'::jsonb,
                 'Designed and built by Muhammad Rasyid Ridho.')
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(std::env::var("PUBLIC_EMAIL").ok().filter(|v| !v.is_empty()))
    .execute(&mut *tx)
    .await?;

    if let Some(home) = home_page(&mut tx).await? {
        section(
            &mut tx,
            home,
            0,
            "hero",
            "Hero Section (Hardcoded System Block)",
            json!({}),
        )
        .await?;
        let job = |period: &str, role: &str, organization: &str| json!({ "period": period, "role": role, "organization": organization });
        let blocks = [
            (
                "bento_projects",
                "01 / Selected Works",
                json!({ "title": "Selected Works", "mode": "featured", "limit": 8 }),
            ),
            (
                "capabilities_grid",
                "02 / Capabilities",
                json!({ "title": "Capabilities", "items": [
                    { "icon": "pen-tool", "title": "UI/UX Design", "description": "Merancang alur dan antarmuka, dari riset sampai prototipe.",
                      "tags": ["Figma", "Adobe Illustrator", "Adobe Photoshop"] },
                    { "icon": "code", "title": "Front-End Development", "description": "Membangun antarmuka responsif dari desain.",
                      "tags": ["React", "Next.js", "Tailwind CSS"] },
                    { "icon": "database", "title": "Back-End Basics", "description": "API dan basis data pendukung aplikasi.",
                      "tags": ["Node.js", "MySQL"] }
                ]}),
            ),
            (
                "experience_timeline",
                "03 / Experience & Leadership",
                json!({ "title": "Experience & Leadership", "items": [
                    job("2022 - Present", "Freelance Full-Stack Developer & UI/UX Designer", "Freelance"),
                    job("2023 - 2024", "UI/UX Designer Intern", "PT Sekawan Media Informatika"),
                    job("", "PIC Public Relation & Service", "Marketing Crew Telkom University Purwokerto"),
                    job("", "Executive Leadership / Event & Web", "HMSE Telkom University Purwokerto"),
                    job("", "Co-founder", "Zetech")
                ]}),
            ),
            (
                "tech_cert_grid",
                "04 / Stack & Certifications",
                json!({ "title": "Stack & Certifications",
                    "groups": [
                        { "name": "Design", "items": ["Figma", "Adobe Illustrator", "Adobe Photoshop"] },
                        { "name": "Development", "items": ["React", "Next.js", "Tailwind CSS", "Node.js", "MySQL"] }
                    ],
                    "certifications": [
                        { "name": "UKK React JS Competency Test", "year": 2023 },
                        { "name": "IT Specialist - HTML CSS", "issuer": "Certiport", "year": 2023 },
                        { "name": "Junior Multimedia Development", "issuer": "Telkom DigiUp", "year": 2022 }
                    ]
                }),
            ),
            (
                "contact_form",
                "05 / Contact",
                json!({ "title": "Contact", "show_budget": true, "show_timeline": true }),
            ),
        ];
        for (order, (block_type, label, content)) in (1..).zip(blocks) {
            let content =
                validate_block(block_type, content).map_err(|e| anyhow::anyhow!("{e}"))?;
            section(&mut tx, home, order, block_type, label, content).await?;
        }
    }

    if let Some(page) = projects_page(&mut tx).await? {
        let content = json!({ "title": "All Projects", "mode": "all", "show_filter": true });
        section(&mut tx, page, 1, "bento_projects", "All Projects", content).await?;
    }

    for (order, p) in (1..).zip(PROJECTS) {
        sqlx::query(
            "INSERT INTO projects (title, slug, summary, category, role, year, tech_stack, bento_span,
                                   is_featured, featured_order, status)
             VALUES ($1, $2, $3, $4, '', $5, $6, $7::bento_size, $8, $9, 'published')
             ON CONFLICT (slug) DO NOTHING",
        )
        .bind(p.title)
        .bind(p.slug)
        .bind(p.summary)
        .bind(p.category)
        .bind(p.year)
        .bind(p.tech.iter().map(|t| t.to_string()).collect::<Vec<_>>())
        .bind(p.span)
        .bind(p.featured)
        .bind(order)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    println!("Seed selesai. Admin: {email}");
    Ok(())
}
