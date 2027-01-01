# Portfolio Dinamis — Type as Hero

`apps/api` (Rust Axum + SQLx + PostgreSQL) dan `apps/web` (React + Vite): situs publik dan dashboard CMS.

## Menjalankan di lokal

```bash
docker compose up -d --wait            # PostgreSQL
cp apps/api/.env.example apps/api/.env # isi JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD (min 12 karakter)
cd apps/api
cargo run --bin seed                   # migrasi + admin + konten awal
cargo run --bin api                    # http://127.0.0.1:8080
```

Di terminal lain, dari root repo:

```bash
pnpm install
pnpm dev:web                           # http://localhost:5173 , admin di /admin
```

Biarkan `VITE_API_BASE_URL` kosong di lokal: Vite meneruskan `/api`, `/sitemap.xml`, dan `/robots.txt` ke API.

## Pemeriksaan

```bash
cd apps/api && cargo clippy --all-targets -- -D warnings
DATABASE_URL=postgres://postgres:postgres@localhost:5432/portfolio cargo test
cd ../.. && pnpm --filter web typecheck && pnpm --filter web build
```

## Keputusan konfigurasi `.env`

| Skenario | `COOKIE_SECURE` | `COOKIE_SAMESITE` | `COOKIE_DOMAIN` |
|---|---|---|---|
| Lokal (HTTP) | `false` | `lax` | kosong |
| Produksi satu root domain (`domain.dev` + `api.domain.dev`) | `true` | `lax` | `domain.dev` |
| Beda domain (`*.pages.dev` + `*.onrender.com`) | `true` | `none` | kosong |

- Disarankan satu root domain. Safari dan browser yang memblokir cookie pihak ketiga dapat menggagalkan login pada skenario beda domain.
- `CORS_ORIGINS` dan `PUBLIC_SITE_URL` diisi origin frontend (tanpa `*`).
- `CLIENT_IP_HEADER` hanya diisi jika API berada di belakang proxy tepercaya; dipakai untuk rate limit.
- `JWT_SECRET`: `openssl rand -hex 32`.

## Contoh curl

```bash
API=http://127.0.0.1:8080

# Bootstrap publik
curl -s $API/api/v1/public/site/bootstrap

# Login, simpan cookie
curl -s -c jar -H 'content-type: application/json' \
  -d '{"email":"EMAIL_ADMIN","password":"PASSWORD_ADMIN"}' $API/api/v1/auth/login

# Proteksi: ketiganya harus 403
HOME_ID=$(curl -s -b jar $API/api/v1/admin/pages | python3 -c 'import sys,json;print(next(p["id"] for p in json.load(sys.stdin)["data"] if p["slug"]=="home"))')
HERO_ID=$(curl -s -b jar $API/api/v1/admin/pages/$HOME_ID | python3 -c 'import sys,json;print(next(s["id"] for s in json.load(sys.stdin)["data"]["sections"] if s["block_type"]=="hero"))')
curl -i -b jar -X DELETE $API/api/v1/admin/sections/$HERO_ID
curl -i -b jar -X DELETE $API/api/v1/admin/pages/$HOME_ID
curl -i -b jar -H 'content-type: application/json' \
  -d "{\"page_id\":\"$HOME_ID\",\"block_type\":\"hero\",\"label\":\"x\"}" $API/api/v1/admin/sections

# SEO
curl -s $API/sitemap.xml
curl -s $API/robots.txt
```

## Skenario uji manual (E2E)

1. Buka `/admin`, pastikan dialihkan ke `/login`, lalu masuk.
2. **Pages → New Page**: judul `Speaking` (slug terisi `speaking`), aktifkan **Tampil di navbar**. Di tab **SEO & Open Graph** isi meta title dan description, lalu simpan.
3. Buka **Builder**, klik **Add Block**, tambahkan minimal 3 jenis blok, isi lewat ikon pensil.
4. Seret pegangan di kiri blok (atau pakai tombol panah) untuk mengubah urutan.
5. **Preview Page** menampilkan draft. `/speaking` di situs publik masih 404.
6. Klik **Publish**. `Speaking` muncul di navbar publik dan di `http://localhost:5173/sitemap.xml`.
7. Buka Builder halaman **Home**: Hero tampil sebagai kartu terkunci tanpa tombol apa pun.

## Cek responsif dan aksesibilitas (DevTools Chrome)

- **Responsif**: Device Toolbar (Ctrl/⌘+Shift+M), lebar 360, 768, 1280, 1440 pada `/`, `/projects`, satu halaman proyek, dan URL yang tidak ada. Tidak boleh ada scroll horizontal atau judul terpotong.
- **Reduced motion**: Ctrl/⌘+Shift+P → *Show Rendering* → *Emulate CSS media feature prefers-reduced-motion* → `reduce`, lalu muat ulang. Gerak geser dan skala harus hilang.
- **JSON-LD**: di Console jalankan `[...document.querySelectorAll('script[type="application/ld+json"]')].map(s => JSON.parse(s.textContent))`. Setelah deploy, cek juga dengan Rich Results Test.

## Endpoint (prefix `/api/v1`)

Respons sukses `{data, meta}`, gagal `{error: {code, message}}`.

| Path | Method |
|---|---|
| `/public/site/bootstrap`, `/public/pages/{slug}`, `/public/projects`, `/public/projects/{slug}` | GET |
| `/public/contact` | POST |
| `/auth/login`, `/auth/logout` | POST |
| `/auth/me`, `/admin/dashboard/stats` | GET |
| `/admin/pages`, `/admin/projects` | GET, POST |
| `/admin/pages/{id}`, `/admin/projects/{id}` | GET, PATCH, DELETE |
| `/admin/pages/{id}/duplicate` | POST |
| `/admin/pages/{id}/sections/reorder` | PATCH |
| `/admin/sections` | POST |
| `/admin/sections/{id}` | PATCH, DELETE |
| `/admin/media`, `/admin/media/{id}` | GET / PATCH, DELETE |
| `/admin/messages`, `/admin/messages/{id}` | GET / PATCH, DELETE |
| `/admin/settings` | GET, PATCH |

Di luar prefix: `/healthz`, `/sitemap.xml`, `/robots.txt`.

## Catatan

- Request mutasi dengan header `Origin` di luar `CORS_ORIGINS` ditolak.
- Logout menghapus cookie; token JWT lama tetap sah sampai kedaluwarsa (8 jam).
- Menjalankan seed ulang memperbarui password dan nama admin, tanpa menimpa konten.
- Komponen UI di `apps/web/src/components/ui` ditulis manual mengikuti pola shadcn/ui.

## Belum dikerjakan (tahap deploy)

- Upload media ke R2. Untuk sekarang gambar diisi lewat URL.
- Saat deploy, `sitemap.xml` dan `robots.txt` dilayani domain API, dan crawler media sosial tidak menjalankan JavaScript. Keduanya perlu Cloudflare Pages Functions di domain frontend.
- Bundle utama web sekitar 250 kB gzip dan masih bisa dipecah.
