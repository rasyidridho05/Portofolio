ALTER TABLE projects ADD COLUMN seo_meta JSONB NOT NULL DEFAULT '{}'::jsonb;
-- Thumbnail via URL sampai Media Library (Tahap 4) tersedia.
ALTER TABLE projects ADD COLUMN thumbnail_url TEXT;
ALTER TABLE projects ADD COLUMN thumbnail_alt TEXT NOT NULL DEFAULT '';
ALTER TABLE site_settings ADD COLUMN default_og_image_url TEXT;

-- Perubahan section harus memperbarui lastmod halaman di sitemap.
CREATE FUNCTION touch_page() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE pages SET updated_at = NOW() WHERE id = COALESCE(NEW.page_id, OLD.page_id);
    RETURN NULL;
END $$;

CREATE TRIGGER page_sections_touch_page
AFTER INSERT OR UPDATE OR DELETE ON page_sections
FOR EACH ROW EXECUTE FUNCTION touch_page();
