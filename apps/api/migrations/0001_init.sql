CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TYPE content_status AS ENUM ('draft', 'published', 'archived');
CREATE TYPE bento_size AS ENUM ('small', 'medium', 'large');

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE media_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    object_key TEXT UNIQUE NOT NULL,
    public_url TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes BIGINT NOT NULL,
    width INT,
    height INT,
    alt_text TEXT NOT NULL CHECK (btrim(alt_text) <> ''),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE pages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    status content_status NOT NULL DEFAULT 'draft',
    is_system_page BOOLEAN NOT NULL DEFAULT FALSE,
    show_in_nav BOOLEAN NOT NULL DEFAULT FALSE,
    show_in_footer BOOLEAN NOT NULL DEFAULT FALSE,
    nav_order INT NOT NULL DEFAULT 100,
    seo_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE page_sections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    page_id UUID NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
    block_type TEXT NOT NULL,
    label TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 1,
    is_visible BOOLEAN NOT NULL DEFAULT TRUE,
    is_locked BOOLEAN NOT NULL DEFAULT FALSE,
    content_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_page_sections_page_order ON page_sections(page_id, sort_order);

CREATE TABLE projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    summary TEXT NOT NULL,
    category TEXT NOT NULL,
    role TEXT NOT NULL,
    year INT NOT NULL,
    tech_stack TEXT[] NOT NULL DEFAULT '{}',
    bento_span bento_size NOT NULL DEFAULT 'medium',
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    featured_order INT NOT NULL DEFAULT 100,
    thumbnail_id UUID REFERENCES media_assets(id) ON DELETE SET NULL,
    live_url TEXT,
    repo_url TEXT,
    case_study_blocks JSONB NOT NULL DEFAULT '[]'::jsonb,
    status content_status NOT NULL DEFAULT 'draft',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE contact_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sender_name TEXT NOT NULL,
    sender_email TEXT NOT NULL,
    subject TEXT,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'unread',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE site_settings (
    id INT PRIMARY KEY CHECK (id = 1),
    brand_name TEXT NOT NULL DEFAULT 'Muhammad Rasyid Ridho',
    availability_text TEXT NOT NULL DEFAULT 'Available for Freelance & Collaboration',
    public_email TEXT,
    social_links JSONB NOT NULL DEFAULT '[]'::jsonb,
    footer_note TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
