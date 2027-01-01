# Panduan Zero-Cost Deployment — Portfolio Dinamis

> **Penting (Verifikasi Kuota Free-Tier):** Kebijakan dan batas kuota free-tier (jam aktif, storage, egress, auto-pause, syarat kartu verifikasi) pada Cloudflare, Render, Neon, Supabase, dan Oracle Cloud dapat berubah sewaktu-waktu. Selalu verifikasi ulang halaman pricing/limits resmi masing-masing penyedia sebelum deploy produksi.

---

## Arsitektur Produksi

- **Frontend + Edge SEO:** Cloudflare Pages (`apps/web`) + Pages Functions (`apps/web/functions/[[path]].ts`) yang menyuntikkan `<title>`, meta SEO, Open Graph, Twitter Card, JSON-LD, serta mem-proxy `/sitemap.xml` dan `/robots.txt` langsung di domain utama.
- **Backend API:** Rust Axum Docker container (`apps/api/Dockerfile`).
- **Database:** PostgreSQL terkelola (Neon Free Tier atau Supabase Free Tier).
- **Media Storage:** Cloudflare R2 (presigned PUT upload langsung dari browser, tidak lewat RAM server Rust).
- **Backup DB Otomatis:** GitHub Actions mingguan (`.github/workflows/db-backup.yml`).

---

## Strategi Domain & Cookie Auth (Wajib Dibaca)

### Rekomendasi Utama: Satu Root Domain via Cloudflare DNS
Gunakan satu root domain yang dikelola Cloudflare DNS:
- Frontend (Cloudflare Pages): `https://domainkamu.dev`
- Backend API (Render / Oracle VM): `https://api.domainkamu.dev`
- Media R2 Public Custom Domain: `https://media.domainkamu.dev`

Konfigurasi env API:
```env
CORS_ORIGINS=https://domainkamu.dev
PUBLIC_SITE_URL=https://domainkamu.dev
COOKIE_DOMAIN=domainkamu.dev
COOKIE_SAMESITE=lax
COOKIE_SECURE=true
```
**Keunggulan:** Cookie HttpOnly `SameSite=Lax` bekerja 100% stabil di semua browser termasuk Safari/iOS (tidak dianggap third-party cookie).

### Fallback: Subdomain Gratis Berbeda (`*.pages.dev` + `*.onrender.com`)
Jika belum memakai custom domain:
```env
CORS_ORIGINS=https://nama-project.pages.dev
PUBLIC_SITE_URL=https://nama-project.pages.dev
COOKIE_DOMAIN=
COOKIE_SAMESITE=none
COOKIE_SECURE=true
```
> **Catatan:** Browser dengan proteksi pelacakan ketat (Safari ITP / Firefox ETP / Chrome Incognito) dapat memblokir cookie lintas situs (`SameSite=None`). Pindah ke satu root domain segera setelah domain siap.

---

## Opsi A: Zero-Cost Tanpa Kartu Kredit (Render Free + Neon/Supabase + Cloudflare Pages + R2)

Cocok untuk mulai paling cepat tanpa VPS manual.

> **Catatan Cold Start:**
> - **Render Free** akan menidurkan (*spin down*) container setelah ~15 menit tanpa trafik; permintaan pertama setelah idle dapat memakan 20–50 detik.
> - **Neon / Supabase Free Tier** dapat melakukan *auto-pause* / *scale-to-zero* setelah idle.
> - **Mitigasi Edge:** `apps/web/functions/[[path]].ts` memakai timeout pendek (`META_TIMEOUT_MS=2500`) + Cloudflare Edge Cache, dan akan langsung *graceful fallback* ke `index.html` SPA tanpa error 500 jika backend sedang cold start.

### Langkah Opsi A
1. **PostgreSQL (Neon / Supabase):**
   - Buat project baru (pilih region terdekat, mis. Singapore) dan salin `DATABASE_URL` (pastikan `?sslmode=require`).
2. **Cloudflare R2:**
   - Buat bucket publik untuk media (mis. `portfolio-media`), hubungkan custom domain (`media.domainkamu.dev`) atau aktifkan `r2.dev` public URL.
   - Buat **R2 API Token** (permission *Object Read & Write* khusus bucket tersebut), catat `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`.
   - Atur **CORS Policy** pada bucket R2 (Settings → CORS Policy):
     ```json
     [
       {
         "AllowedOrigins": ["https://domainkamu.dev", "http://localhost:5173"],
         "AllowedMethods": ["PUT", "GET", "HEAD"],
         "AllowedHeaders": ["Content-Type", "Cache-Control", "Content-Disposition"],
         "ExposeHeaders": ["ETag"],
         "MaxAgeSeconds": 3600
       }
     ]
     ```
3. **Backend API di Render:**
   - Hubungkan repo GitHub ke Render → **New Blueprint** (otomatis membaca `render.yaml` di root repo), atau buat **Web Service** Docker dengan Root Directory `apps/api`.
   - Isi seluruh env var bertanda `sync: false` di dashboard Render.
   - Pastikan `/healthz` mengembalikan `200 ok`.
4. **Migrasi & Seed Admin Produksi:**
   - Migrasi SQLx berjalan otomatis saat container `api` startup.
   - Untuk membuat akun admin awal & halaman sistem (`home`, `about`, `projects`, `contact`), jalankan sekali dari lokal dengan `DATABASE_URL` produksi (atau Render Shell):
     ```bash
     cd apps/api
     DATABASE_URL="postgres://..." \
     ADMIN_EMAIL="admin@domainkamu.dev" \
     ADMIN_PASSWORD="password-minimal-12-karakter" \
     ADMIN_NAME="Muhammad Rasyid Ridho" \
     PUBLIC_EMAIL="hello@domainkamu.dev" \
     cargo run --release --bin seed
     ```
5. **Frontend di Cloudflare Pages:**
   - Buat project Pages dari repo GitHub:
     - **Build command:** `pnpm install --frozen-lockfile && pnpm --filter web build`
     - **Build output directory:** `apps/web/dist`
     - **Root directory:** `/` (atau kosong)
   - Set Environment Variables di Cloudflare Pages (Production):
     - `VITE_API_BASE_URL=https://api.domainkamu.dev` (untuk build Vite)
     - `API_ORIGIN=https://api.domainkamu.dev` (untuk Pages Function `functions/[[path]].ts`)
     - `META_TIMEOUT_MS=2500` (opsional)
   - Catatan: Cloudflare Pages otomatis mendeteksi folder `apps/web/functions` jika Root Directory diatur ke `apps/web`, **atau** bila build dari root monorepo, pastikan `functions/` ikut ter-deploy (paling bersih: set **Root directory** di Cloudflare Pages ke `apps/web` dengan build command `pnpm --dir ../.. install --frozen-lockfile && pnpm build` dan output `dist`).

---

## Opsi B: Zero-Cost Tanpa Cold Start (Oracle Cloud Always Free ARM VM + Caddy)

Cocok untuk performa instan 24/7 tanpa cold start.

1. **Provision VM ARM64 (Ampere A1.Flex):**
   - OS: Ubuntu 24.04 ARM64.
   - Buka port **80/TCP** dan **443/TCP** di Oracle VCN Security List **dan** firewall OS (`ufw allow 80,443/tcp`).
2. **DNS:**
   - Arahkan A Record `api.domainkamu.dev` ke IP publik VM Oracle (mode DNS-only / abu-abu dulu saat verifikasi TLS Caddy, atau aktifkan proxy Cloudflare dengan SSL Full Strict).
3. **Install Docker & Deploy:**
   ```bash
   git clone <repo-url> portfolio && cd portfolio
   cp apps/api/.env.example apps/api/.env
   # Edit apps/api/.env (DATABASE_URL, JWT_SECRET, CORS_ORIGINS, PUBLIC_SITE_URL, COOKIE_*, R2_*, CLIENT_IP_HEADER=x-real-ip)
   API_DOMAIN=api.domainkamu.dev docker compose -f deploy/oracle/docker-compose.yml up -d --build
   ```
4. **Jalankan Seed Admin di dalam container:**
   ```bash
   docker compose -f deploy/oracle/docker-compose.yml exec \
     -e ADMIN_EMAIL="admin@domainkamu.dev" \
     -e ADMIN_PASSWORD="password-minimal-12-karakter" \
     -e ADMIN_NAME="Muhammad Rasyid Ridho" \
     api /usr/local/bin/seed
   ```
5. **Frontend:** tetap deploy ke Cloudflare Pages sama seperti Opsi A.

---

## Alternatif Frontend di Vercel (`apps/web/vercel.json` + `apps/web/proxy.ts`)

Jika frontend di-deploy ke **Vercel** (mis. memakai project & custom domain yang sudah ada seperti `https://www.rasyidridho.my.id`):
- **Root Directory:** `apps/web`
- **Framework Preset:** `Vite`
- **Install Command:** `pnpm --dir ../.. install --frozen-lockfile`
- **Build Command:** `pnpm build`
- **Output Directory:** `dist`
- **Environment Variables (Production):**
  - `VITE_API_BASE_URL=https://api.rasyidridho.my.id` *(atau URL Render)*
  - `API_ORIGIN=https://api.rasyidridho.my.id` *(dipakai `apps/web/proxy.ts` untuk Edge SEO Meta Injection & proxy `/sitemap.xml` + `/robots.txt`)*
  - `META_TIMEOUT_MS=2500` *(opsional)*
- Pada backend Rust API, pastikan:
  - `CORS_ORIGINS=https://www.rasyidridho.my.id,https://rasyidridho.my.id`
  - `PUBLIC_SITE_URL=https://www.rasyidridho.my.id`
  - `COOKIE_DOMAIN=rasyidridho.my.id` & `COOKIE_SAMESITE=lax` & `COOKIE_SECURE=true` *(jika API berada di `api.rasyidridho.my.id`)*

---

## Setup GitHub Actions Backup Mingguan

Di repositori GitHub → **Settings → Secrets and variables → Actions**, tambahkan:
- **Wajib:** `DATABASE_URL` (connection string PostgreSQL produksi).
- **Opsional (untuk salinan ke bucket privat R2):** `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BACKUP_BUCKET` (gunakan bucket **privat**, bukan bucket media publik).

Jika secret R2 backup tidak diisi, workflow tetap menyimpan dump `.sql.gz` sebagai **GitHub Actions private artifact** (retensi 30 hari). Kamu bisa langsung mengujinya dari tab **Actions → Weekly PostgreSQL Backup → Run workflow**.
