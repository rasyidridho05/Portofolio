# Project Context — Dynamic Portfolio Website ("Type as Hero" Dark Monochrome)

Kamu bertindak sebagai Senior Full-Stack Engineer (React/TanStack + Rust Axum + PostgreSQL) dan UI/UX Engineer. Kita sedang membangun website portfolio dinamis milik Muhammad Rasyid Ridho beserta custom CMS Admin Dashboard berdasarkan `prd_portfolio_dinamis.pdf` dan `Logo.png` terlampir.

## Arsitektur & Tech Stack
- **Monorepo:** `apps/web` (frontend SPA via `pnpm`) dan `apps/api` (backend Rust via `cargo`).
- **Frontend:** React + Vite + TypeScript (strict, tanpa `any`), TanStack Router, TanStack Query, TanStack Table, TanStack Form + Zod, Tailwind CSS, shadcn/ui (khusus Admin Dashboard), Lucide Icons, Framer Motion.
- **Backend:** Rust + Axum + Tokio + SQLx (PostgreSQL, prepared queries), Serde + Validator/Garde, Tower/tower-http + `tower_governor`, Argon2id + `jsonwebtoken` + `axum-extra` (`CookieJar`), `aws-sdk-s3` (Cloudflare R2 presigned PUT), opsional `utoipa`.
- **Database:** PostgreSQL (`JSONB`, `UUID`, `TIMESTAMPTZ`, ENUM `content_status` & `bento_size`).
- **Deployment Target (Zero-Cost):** Cloudflare Pages (frontend + Pages Functions untuk SEO edge meta injection), Render Free atau Oracle Cloud Always Free ARM VM (Rust Docker), Neon/Supabase Free Tier (PostgreSQL), Cloudflare R2 (media storage).

## Identitas Visual & Design Tokens (Wajib Konsisten)
Adaptasi warna dari `Logo.png` (monogram geometris huruf "R" metalik chrome/titanium) dengan main color hitam:
- `--bg-canvas`: `#050506` (Void Black)
- `--bg-surface`: `#0D0D10` (Obsidian Surface)
- `--bg-elevated`: `#16161A` (Graphite Elevated)
- `--border-hairline`: `#242429`
- `--border-metallic`: `rgba(214, 216, 220, 0.18)`
- `--text-primary`: `#F4F4F5`
- `--text-secondary`: `#A1A1AA`
- `--text-muted`: `#71717A`
- `--metal-dark`: `#2B2B30`, `--metal-mid`: `#8A8D94`, `--metal-highlight`: `#ECEEF0`
- `--metal-gradient`: `linear-gradient(125deg, #52555C 0%, #ECEEF0 42%, #7D8088 72%, #2B2B30 100%)`
- Status Admin ONLY: Published `#22C55E` (tint `#052E16`), Draft `#F59E0B` (tint `#451A03`), Danger `#EF4444` (tint `#450A0A`).
- Tipografi: Display `Overused Grotesk` (atau `Space Grotesk` sebagai fallback self-hosted/Google Fonts), Body `Inter`, Mono `JetBrains Mono`.
- Hapus drop shadow abu-abu light-mode dari `Logo.png` dan gunakan format SVG vektor transparan dengan rim light tipis untuk latar gelap.

## Aturan Non-Negotiable (Guardrails)
1. **Proteksi Hero Section (Defense in Depth):**
   - Hero Section pada halaman `/` (`slug = 'home'`) di-render statis/hardcoded di luar `<DynamicSectionRenderer />`.
   - Admin Dashboard menampilkan baris Hero sebagai kartu terkunci (`read-only`, tanpa edit/hide/delete/drag).
   - Backend Rust wajib menolak `POST/PATCH/DELETE` dengan `block_type == "hero"` atau `is_locked == true` serta menolak penghapusan halaman dengan `is_system_page == true` menggunakan status `403 Forbidden`.
2. **Keamanan & Sanitasi:**
   - Zero raw HTML execution (`rich_text` memakai Markdown terbatas yang di-sanitize).
   - Reserved slugs ditolak di frontend & backend: `admin`, `api`, `login`, `projects`, `assets`, `sitemap.xml`, `robots.txt`.
   - Tidak ada endpoint registrasi publik; admin dibuat lewat CLI seed dari environment variable.
3. **Animasi & Aksesibilitas:**
   - Root React dibungkus `<MotionConfig reducedMotion="user">`.
   - Animasikan properti GPU-composited saja (`transform`, `opacity`, `clip-path`).
   - Easing standar: `[0.22, 1, 0.36, 1]`.
   - Target WCAG 2.2 AA (kontras tinggi, focus ring perak jelas, touch target min 24px / 40–44px untuk CTA, satu `<h1>` semantik per halaman, `alt_text` wajib).
4. **Kualitas Output:**
   - Tulis kode lengkap dan siap dijalankan tanpa placeholder `// TODO` pada logika inti.
   - Lingkungan dev lokal diasumsikan macOS / Linux friendly (gunakan `pnpm` dan image Docker yang kompatibel ARM64/Apple Silicon).
   - Setiap selesai mengerjakan sebuah tahap, jalankan pemeriksaan build/compile yang relevan (`cargo check`, `cargo test`, `pnpm build`, typecheck) dan ringkas file yang dibuat/diubah plus langkah verifikasi manual.