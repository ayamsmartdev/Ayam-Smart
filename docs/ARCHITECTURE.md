# ARCHITECTURE — AYAMSMART

> Bagaimana sistem dibangun dan **kenapa**. Bagian §11 Keputusan wajib dibaca AI baru.
> Terakhir diupdate: 23 Oktober 2026.

---

## 1. Gambaran Sistem

```
 HP / Tablet (browser)
        │  HTML + interaksi (tanpa akses DB, tanpa secret)
        ▼
 Next.js di Vercel ──────────────► Supabase (PostgreSQL)
  • Server Components (baca)         • RLS aktif, tanpa policy publik
  • Server Actions (tulis + cek PIN) • diakses hanya dengan secret key dari server
  • src/lib/recommend.ts (rekomendasi bahan)
        │
        │ POST JSON (header X-Forecast-Secret)
        ▼
 Python Function di Vercel (api/forecast.py)
  • stateless: terima riwayat penjualan → kembalikan prediksi
  • numpy saja (Ridge ditulis sendiri, D-25) + package forecasting/
```

Alur utama: **simpan data → server ambil riwayat → panggil Python → simpan hasil ke `forecasts`
→ dashboard membaca hasil tersimpan.**

---

## 2. Stack

| Lapisan | Teknologi | Catatan |
|---|---|---|
| Framework | Next.js 16.4.2 (App Router, Turbopack) + TypeScript strict | Dibuat dengan create-next-app 16.4.2; Cache Components & Partial Prefetching dimatikan (D-16); Tailwind lewat loader `@tailwindcss/turbopack` di `next.config.ts` (tanpa PostCSS config) |
| Styling | Tailwind CSS v4 murni | Tanpa component library (D-01); tema & token di `STYLEGUIDE.md` (D-17) |
| Font | Plus Jakarta Sans Variable (`@fontsource-variable/plus-jakarta-sans`) | Di-host sendiri, tanpa panggilan Google Fonts saat build |
| Grafik | Recharts 3 | Satu-satunya library UI tambahan |
| Data access | `@supabase/supabase-js` 2.x, hanya di modul `server-only` | D-05 |
| Validasi | Manual di server (`clean*Input` di `src/lib/data/*`) | Tanpa zod, agar dependency tetap ringan (D-23) |
| Database | Supabase (PostgreSQL), region Singapore | Free plan (D-02, D-13) |
| Forecast | Python 3.12 + numpy (tanpa scikit-learn & FastAPI di runtime) | Vercel Python Function di folder `/api` (D-03, D-25); versi dikunci di `.python-version` & `requirements.txt` |
| Hosting | Vercel, region fungsi **Singapura (`sin1`)** via `vercel.json` | Hobby plan, keputusan klien (D-13); region dekat pengguna & Supabase (D-19) |
| Repo & IDE | GitHub (public, akun AYAMSMART) + VS Code lokal | D-09, D-15 |

---

## 3. Struktur Folder

```
/
├─ AGENTS.md  CLAUDE.md  README.md  .env.example
├─ .python-version                  # "3.12" — sama dengan default Vercel
├─ requirements.txt                 # dependency Python RUNTIME (dipasang Vercel, versi di-pin): numpy saja
├─ requirements-dev.txt             # khusus laptop: -r requirements.txt + pytest + scikit-learn (pembanding tes)
├─ pytest.ini                       # root repo masuk sys.path untuk tes
├─ api/
│  └─ forecast.py                   # Python Function → /api/forecast (kelas `handler`, cek secret, kontrak §6.1) ✅
├─ forecasting/                     # package Python murni, bisa dites tanpa server
│  ├─ __init__.py
│  ├─ features.py                   # `Series` (riwayat satu kategori) + fitur Ridge ✅
│  ├─ models.py                     # Ridge numpy + peramal ridge (utama) / ma7 (cadangan) + faktor ✅
│  ├─ backtest.py                   # rolling-origin backtest + WAPE + backtest Ridge banyak alpha sekaligus ✅
│  ├─ run.py                        # Ridge ≥ 28 hari (pilih alpha), ma7 cadangan, pembanding, rentang, peringatan ✅
│  └─ contract.py                   # validasi request & susun response §6.1 ✅
├─ tests/
│  ├─ test_models.py                # pytest: Ridge identik dengan scikit-learn ✅ (dev only)
│  ├─ test_forecasting.py           # pytest: fitur, peramal, backtest, pemilihan, rentang, kontrak ✅
│  ├─ test_api_forecast.py          # pytest: HTTP 401/503/400/413/500/200 dengan server lokal ✅
│  └─ test_demo_data.py             # pytest: generator data simulasi ✅
├─ scripts/
│  ├─ generate_demo_data.py         # generator data simulasi dataset 'demo' (seed tetap) → scripts/out/demo_data.sql (diabaikan Git) ✅
│  └─ forecast_demo_request.py      # contoh body POST /api/forecast dari data simulasi → scripts/out/forecast_request.json ✅
├─ supabase/
│  ├─ migrations/                   # 0001_init.sql, dst. Dijalankan berurutan
│  └─ seed/                         # data contoh opsional dataset demo: resep_contoh.sql, stok_contoh.sql
└─ src/
   ├─ proxy.ts                      # Next 16 "proxy" (pengganti middleware): halaman tulis → /pin (D-21)
   ├─ app/                          # rute berbahasa Indonesia (D-18)
   │  ├─ layout.tsx                 # font, latar, AppShell, FreshnessGuard; revalidate = 60 (D-19)
   │  ├─ loading.tsx                # kerangka halaman saat rute masih dimuat
   │  ├─ globals.css                # token tema, utilitas glass/glass-bar
   │  ├─ page.tsx                   # Beranda (daftar belanja besok, saran hari ini, grafik, 7 hari, food waste, selisih stok)   ✅ forecast tersimpan, mode demo/live
   │  ├─ prediksi/                  # Prediksi per kategori + model, error, peringatan, Hitung ulang ✅ forecast tersimpan
   │  ├─ bahan/                     # Rekomendasi beli besok / 7 hari semua item + catat stok item dipantau (PIN) ✅
   │  │  ├─ needs-view.tsx  stock-section.tsx  stock-card.tsx
   │  ├─ rekap/                     # Rekap porsi terjual per kategori (PIN, live) — cadangan bila penjualan dari kasir ✅
   │  ├─ waste/                     # Food waste (PIN): ringkasan 7 hari semua item + grafik 14 hari (bisa dipencet), catat, riwayat ✅
   │  │  ├─ waste-form.tsx  waste-manager.tsx  waste-chart.tsx
   │  ├─ pengaturan/                # Menu, bahan, resep, setelan (PIN) ✅ data nyata
   │  │  ├─ menu-manager.tsx  ingredient-manager.tsx  recipe-editor.tsx  settings-form.tsx
   │  ├─ import/                    # Import CSV              (PIN)   template saja; unggah belum
   │  ├─ lainnya/                   # Menu tambahan (HP)
   │  ├─ pin/                       # Form PIN                        ✅
   │  └─ status/                    # Cek koneksi 10 tabel (tanpa isi data, tidak di navigasi) ✅
   ├─ actions/                      # Server Actions — SEMUA penulisan data, masing-masing cek PIN sendiri
   │  ├─ pin.ts  rekap.ts  forecast.ts  waste.ts  menus.ts  ingredients.ts  recipes.ts  settings.ts
   │  ├─ dataset.ts                 # ganti mode tampilan demo/live (cookie saja, tanpa PIN, D-32)
   ├─ components/
   │  ├─ icons.tsx                  # ikon SVG buatan sendiri
   │  ├─ ui/                        # Panel, Button, Badge, GroupedList, Stepper, Segmented, PageHeader,
   │  │                             # Toast, ConfirmDialog + DialogError
   │  ├─ hooks/                     # useActionRunner (aksi + error + PIN habis), useLeaveGuard (D-24)
   │  ├─ dataset/                   # DatasetBar (label + pilih mode), RecalculateButton, ForecastNotice, DatabaseDown
   │  ├─ charts/                    # SalesChart (Recharts)
   │  ├─ dashboard/                 # AdvicePanel (D-40), ItemAvatar, ReadinessCard (D-44), AccuracyBadge (D-45)
   │  └─ layout/                    # app-shell, nav (sidebar + tab bar), brand-mark, freshness-guard
   └─ lib/
      ├─ cn.ts  date.ts  format.ts  # util; tanggal selalu WIB lewat date.ts
      ├─ env.ts                     # requireEnv(), server-only
      ├─ supabase-server.ts         # client Supabase server-only (secret key)                  ✅
      ├─ pin-token.ts               # tanda tangan/verifikasi cookie PIN (TANPA server-only: dipakai proxy) ✅
      ├─ pin.ts                     # isPinVerified(), cek PIN, rate limit (server-only)         ✅
      ├─ data/                      # baca & validasi per domain (server-only)                   ✅
      │  ├─ rekap.ts  menus.ts  ingredients.ts  recipes.ts  settings.ts
      │  ├─ stock.ts                # item dipantau + buku stok 60 hari untuk kartu Bahan (kolom 0005, baris lama dari kolom lama)
      │  ├─ dashboard.ts            # baca data 1 dataset → buildDashboard; loadDashboardPage (pilihan mode + angka)
      │  ├─ select-all.ts           # baca berhalaman (batas 1000 baris Supabase)
      │  ├─ waste.ts                # pilihan item, riwayat waste, fakta waste untuk hitungan
      ├─ inventory.ts               # stok umum semua item: validasi, buku stok (D-42), rekomendasi beli (§7, murni)
      ├─ waste.ts                   # validasi waste, ayam terbuang per hari, tingkat waste (murni)  ✅
      ├─ dashboard.ts               # susun angka Beranda/Prediksi/Bahan dari forecast tersimpan (murni)  ✅
      ├─ advice.ts                  # saran berbasis aturan dari DashboardSnapshot (murni, D-40)  ✅
      ├─ dataset.ts                 # mode demo/live: cookie + otomatis (live jika ≥ 14 hari) (server-only) ✅
      ├─ forecast-request.ts        # susun body §6.1 + baca response (murni, bisa dites)        ✅
      ├─ forecast-client.ts         # baca data → panggil Python → simpan hasil; baca hasil terakhir (server-only) ✅
      └─ csv.ts                     # parse & validasi CSV                                       belum
```

> File bertanda **sementara** diganti saat data tersambung ke Supabase. Bentuk data yang dikembalikan
> `preview.ts` (`PreviewSnapshot`) dipertahankan supaya halaman tidak perlu dirombak.

> **Catatan rute:** folder `api/` di root adalah Vercel Function, bukan rute Next.js. Jangan
> membuat Route Handler Next.js di `/api/forecast` agar tidak bentrok. Perilaku ini diverifikasi di spike T-10.

---

## 4. Skema Database

Semua tabel memakai RLS aktif tanpa policy (hanya secret key server yang bisa akses).
Kolom `dataset` bernilai `'demo'` atau `'live'` (D-08).

| Tabel | Kolom utama | Catatan |
|---|---|---|
| `menus` | `id uuid pk`, `name text` (unik tanpa beda huruf besar/kecil), `description text null` (isi varian, ≤ 200 karakter), `price int null`, `is_active bool`, `sort_order int`, `created_at`, `updated_at` | **Satu baris = satu kategori menu** (D-26); nama tabel & kolom `menu_id` tetap. Urutan = urutan di Rekap |
| `ingredients` | `id uuid pk`, `name text` (unik), `unit text` = satuan pakai/stok, teks bebas huruf kecil 1–20 (D-38, 0006), `kind text` (`bahan`/`perlengkapan`), `track_stock bool`, `purchase_unit text null` (huruf kecil, 1–20, ≠ `unit`), `units_per_purchase numeric(10,2) null` (0–100.000, berpasangan dengan `purchase_unit`), `content_varies bool` (wajib punya satuan beli), `is_active bool`, `created_at`, `updated_at`. **Transisi:** `is_chicken`, `pieces_per_kg` masih ada sampai 0006 | Item stok umum (D-36): bahan baku dan perlengkapan. Data ayam lama → dipantau, beli `kg`, isi = `pieces_per_kg`, isi tidak tetap |
| `menu_ingredients` | `menu_id fk`, `ingredient_id fk`, `qty_per_portion numeric`, pk(`menu_id`,`ingredient_id`) | Resep |
| `daily_sales` | `id`, `dataset`, `sale_date date`, `menu_id fk`, `qty int ≥ 0`, `created_at`, `updated_at`, unique(`dataset`,`sale_date`,`menu_id`) | Upsert per tanggal + menu |
| `daily_context` | `dataset`, `ctx_date date`, `tag text` (`ramai`/`sepi`/`libur`/`gajian`/`tutup`), `note text`, pk(`dataset`,`ctx_date`) | Penanda hari, boleh tanggal mendatang |
| `food_waste` | `id`, `dataset`, `waste_date date`, `menu_id fk null`, `ingredient_id fk null`, `qty numeric > 0`, `reason text` (`tidak_laku`/`rusak`/`kedaluwarsa`/`lainnya`), `note`, `created_at` | Check: tepat satu dari `menu_id`/`ingredient_id` terisi |
| `forecast_runs` | `id uuid pk`, `dataset`, `created_at`, `status text` (`ok`/`failed`), `summary jsonb` | `summary`: per menu → model, error, jumlah hari data, peringatan |
| `forecasts` | `id`, `run_id fk`, `dataset`, `target_date date`, `menu_id fk`, `predicted numeric`, `lower numeric null`, `upper numeric null` | Dashboard membaca run `ok` terbaru |
| `daily_stock` | `dataset`, `stock_date date`, `ingredient_id fk`, `bought_qty numeric(10,2) null` (satuan beli), `bought_units numeric(10,2) null` (isi asli, satuan stok), `leftover numeric(10,2) null` (satuan stok), semua 0–100.000, `updated_at`, pk(`dataset`,`stock_date`,`ingredient_id`), check minimal satu terisi. **Transisi:** `bought_kg`, `bought_pieces`, `leftover_pieces` masih ada sampai 0006 | Stok per item dipantau (D-29, D-36): belanja boleh diisi kapan saja; sisa = yang tersisa saat tutup. Baris tidak ada = tidak dicatat. Bilangan bulat untuk satuan per biji divalidasi di server (`units.ts`) |
| `settings` | `key text pk`, `value jsonb`, `updated_at` | `buffer_pct` (0–100, default 10). `pieces_per_chicken` dihapus di 0002; `pieces_per_kg` global dari 0002 dipindah ke `ingredients` di 0003 (D-28) |
| `pin_attempts` | `key text pk` (hash IP), `count int`, `window_start timestamptz` | Rate limit PIN |

**Aturan data**
- Hari tanpa baris `daily_sales` = tidak ada data (bukan 0). Hari bertanda `tutup` dikeluarkan dari training.
- Tanggal selalu `date` (tanpa jam), dihitung dalam Asia/Jakarta.
- Menu/bahan yang sudah punya riwayat (rekap, waste, resep) tidak bisa dihapus (FK `restrict`); cukup `is_active = false`.
- Satuan bahan dikunci (UI + server) jika bahan sudah dipakai di resep atau waste.
- Rekap menyimpan **semua menu aktif termasuk 0** (0 = terjual nol). Warung tutup = hapus rekap porsi tanggal itu
  + `daily_context.tag = 'tutup'`; **stok tidak dihapus** (isi freezer tetap ada, D-29). Rekap hanya untuk hari ini s.d. 30 hari lalu dan hanya dataset `live` (D-22).
- Stok boleh tidak diisi (semua kosong = baris dihapus). Belanja dan sisa disimpan terpisah (pagi belanja, malam sisa).
  Hanya untuk bahan aktif yang dibeli per kg. Hitungan selisih di `src/lib/stock.ts` (murni, dites):
  `dibeli = bought_pieces ?? round(bought_kg × perkiraan)`, `tersedia = sisa terakhir + dibeli`,
  `sisa seharusnya = tersedia − Σ porsi × resep`, `selisih = sisa seharusnya − leftover_pieces`.
  Sisa terakhir = sisa hari sebelumnya, melewati hari bertanda `tutup` (maks. 7 hari); jika hari buka sebelumnya tidak
  punya sisa → tidak diketahui, selisih tidak dihitung. Perkiraan potong/kg = rata-rata 14 hari (belanja yang potongnya
  terisi), cadangan `ingredients.pieces_per_kg`.
- File SQL: `supabase/migrations/0001_init.sql`, `0002_kategori_stok.sql`, `0003_konversi_per_bahan.sql`, `0004_belanja_sisa.sql` (idempoten, dijalankan berurutan). Database live: project Supabase region Singapura.

---

## 5. Alur Data

**Input rekap (F2) — sudah berjalan** (`src/actions/rekap.ts`)
1. Server Action menerima tanggal + daftar `{menuId, qty}`, cek PIN (`isPinVerified`), validasi manual.
2. Upsert ke `daily_sales` dataset `live` untuk semua kategori aktif; hapus tag `tutup` jika ada. Data tersimpan di
   titik ini.
3. **Stok ayam disimpan terpisah** (D-34): halaman **Bahan** → `saveStock` (validasi `cleanStockInput`, upsert/hapus
   `daily_stock`), bisa untuk tanggal mana pun s.d. 30 hari lalu. Selisih stok dihitung dari rekap porsi yang **sudah
   tersimpan** untuk tanggal itu.
4. Setelah tersimpan: `runForecast('live')` (`src/lib/forecast-client.ts`, D-31) — ditunggu di action yang sama
   (±1 dtk). Hasilnya ikut di response (`forecast: { ok, message }`) → toast "Prediksi diperbarui." atau
   "Prediksi gagal diperbarui: <alasan>". **Rekap tetap tersimpan walau forecast gagal.**

**Forecast (T-18) — sudah berjalan** (`src/lib/forecast-client.ts`, `src/actions/forecast.ts`)
1. Baca kategori aktif, `daily_sales` ≤ 407 hari terakhir (berhalaman 1000 baris, batas Supabase), `daily_context`,
   sisa freezer bahan ayam, resep kategori → bahan ayam.
2. `buildForecastRequest` (`src/lib/forecast-request.ts`): hari tutup dibuang; `start_date` = sehari setelah rekap/tutup
   terakhir; horizon 7; maks 400 hari per seri; `censored_dates` = hari sisa ayam 0 untuk kategori yang resepnya
   memakai bahan ayam itu; penanda hari (kecuali `tutup`) dari awal riwayat s.d. akhir horizon.
3. `POST FORECAST_URL` + header secret, batas waktu 20 dtk; response divalidasi (`parseForecastResponse`).
4. Simpan: 1 baris `forecast_runs` (`status ok`, `summary` = `start_date`, `horizon`, `menus{id: model, error_pct,
   data_days, warnings}`, `meta`) + titik di `forecasts`. Jika simpan titik gagal, run dihapus lagi. Run > 30 hari
   dihapus (titiknya ikut, cascade).
5. Gagal (env kosong, fungsi mati/timeout, 401/400/5xx, response aneh, gagal simpan) → baris `status failed` dengan
   `summary.error` berbahasa Indonesia; halaman Prediksi/Beranda/Bahan menampilkannya sampai ada run ok yang lebih baru.
6. Tombol **Hitung ulang / Hitung prediksi** di halaman Prediksi (dan Beranda/Bahan saat prediksi kosong) →
   `recalculateForecast(dataset yang tampil)` (cek PIN). Kartu Prediksi di Rekap dihapus (D-34).

**Kelola master data — sudah berjalan** (`src/actions/menus.ts`, `ingredients.ts`, `recipes.ts`, `settings.ts`)
- Setiap action: cek PIN → validasi → tulis → `revalidatePath` → `{ ok, message }` atau `{ ok: false, error, needPin? }`.
- Error PostgreSQL diterjemahkan: `23505` (nama dobel) dan `23503` (masih dipakai) → pesan Bahasa Indonesia.
- Simpan resep: upsert baris baru/berubah dulu, baru hapus baris yang dibuang (tidak hilang jika gagal di tengah).

**Food waste (F7, T-21) — sudah berjalan** (`src/actions/waste.ts`, `src/lib/waste.ts`, D-35)
- `addWaste` / `updateWaste` / `deleteWaste`: cek PIN → tanggal hari ini s.d. 30 hari lalu → `cleanWasteInput`
  (porsi kategori **atau** bahan, jumlah > 0 maks 2 desimal, bulat untuk porsi/potong/pcs/gelas, alasan, catatan ≤ 200)
  → tulis `food_waste` dataset `live` (ubah/hapus juga dibatasi `dataset = 'live'`).
- **Ayam terbuang** = catatan bahan ayam (potong) + porsi kategori × takaran ayam di resep. Tingkat waste = ayam terbuang
  ÷ (ayam terpakai menurut rekap + ayam terbuang).
- Kartu stok (Bahan) & Beranda: **tidak tercatat = selisih stok − ayam terbuang tercatat** di hari yang sama.

**Import CSV (F3):** parse → validasi per baris → pratinjau → konfirmasi → upsert batch → forecast ulang.

**Mode demo (F9) — sudah berjalan** (`src/lib/dataset.ts`, `src/actions/dataset.ts`, D-32)
- Beranda, Prediksi, Bahan membaca satu dataset: cookie `as_dataset` (`demo`/`live`) pilihan pengguna, atau otomatis
  `live` jika rekap warung ≥ 14 hari dalam 60 hari terakhir, selain itu `demo`. Kartu di atas halaman (DatasetBar)
  menampilkan label **Simulasi** / **Data warung**, alasan pilihan otomatis, pilihan mode, dan "Pilih otomatis".
- Rekap, stok, dan forecast otomatis setelah rekap selalu `live`. Prediksi `demo` dihitung lewat tombol Hitung prediksi
  (PIN) di Beranda/Prediksi/Bahan saat mode Simulasi.
- Angka halaman (`src/lib/dashboard.ts`): tanggal fokus = besok jika ada di prediksi, selain itu titik terdekat ≥ hari
  ini; kebutuhan bahan = prediksi × resep + cadangan − **sisa freezer terakhir**, potong/kg = rata-rata belanja 14 hari
  atau angka pengaturan; total semua kategori tanpa kisaran (kisaran per kategori tidak bisa dijumlah); "Selisih stok
  7 hari" = Σ selisih harian (§ D-29) yang bisa dihitung; peringatan "ada rekap baru setelah prediksi dihitung".

---

## 6. Pipeline Forecast

### 6.1 Kontrak API

`POST /api/forecast` · header `X-Forecast-Secret: <FORECAST_SECRET>`

Request:
```json
{
  "horizon": 5,
  "start_date": "2026-10-27",
  "series": [
    {
      "menu_id": "uuid",
      "history": [ { "date": "2026-09-01", "qty": 40 } ],
      "censored_dates": [ "2026-09-03" ]
    }
  ],
  "context": [ { "date": "2026-10-30", "tag": "gajian" } ]
}
```

Aturan validasi (`forecasting/contract.py`; salah → **400** dengan pesan Indonesia):

| Field | Aturan |
|---|---|
| `horizon` | bilangan bulat 1–7 |
| `start_date` | `YYYY-MM-DD`; semua tanggal `history` harus sebelum tanggal ini |
| `series` | 1–50 seri, `menu_id` unik (string 1–64 karakter) |
| `history` | ≤ 400 baris, tanggal unik, `qty` angka 0–100.000 (boleh desimal) |
| `censored_dates` | opsional. Hari **stok ayam habis** (sisa freezer 0) untuk kategori ayam. Tanggal yang tidak ada di `history` diabaikan. Hanya memicu peringatan (D-30) |
| `context` | opsional, ≤ 400, satu tag per tanggal, tag ∈ `ramai`, `sepi`, `libur`, `gajian` (boleh tanggal mendatang) |
| `series[].initial_daily` | opsional (D-44), 0–100.000: perkiraan porsi/hari dari pemilik. Dipakai hanya bila riwayat < 7 hari: 0 hari → `model: "awal"` (prediksi = perkiraan), 1–6 hari → `model: "campuran"` ((perkiraan × (7 − n) + rata-rata data × n) ÷ 7); tanpa rentang & tanpa uji error. `history` boleh kosong |

Status lain: secret salah/tidak ada **401**, `FORECAST_SECRET` kosong di server **503**, body > 1 MB **413**,
galat tak terduga **500** (tanpa detail; detail di log Vercel). `GET` (dengan secret) = cek kesehatan.

Response:
```json
{
  "results": [
    {
      "menu_id": "uuid",
      "model": "ridge",
      "error_pct": 18.2,
      "baseline_error_pct": 18.9,
      "alpha": 10.0,
      "data_days": 56,
      "forecast": [ { "date": "2026-10-27", "predicted": 42.3, "lower": 35.0, "upper": 50.1 } ],
      "factors": [ { "key": "tgl_1_5", "effect": 1.8 }, { "key": "hari_0", "effect": -1.1 } ],
      "warnings": []
    }
  ],
  "meta": { "version": "d33", "compute_ms": 210.4, "import_ms": 217.0, "cold_start": false }
}
```

Field D-33: `baseline_error_pct` = WAPE rata-rata 7 hari sebagai pembanding (null jika < 14 hari); `alpha` = regularisasi
Ridge terpilih (null jika `ma7`); `factors` = pengaruh faktor menurut Ridge dalam porsi (kosong jika `ma7`): `hari_0…hari_6`
(Senin…Minggu, selisih terhadap rata-rata ketujuh hari), `tgl_1_5`, `tgl_6_10`, `tag_*` (hanya tag yang pernah muncul di
riwayat), `tren` (porsi per bulan). Dibaca sebagai pengaruh tambahan di luar pola minggu lalu.

Seri tanpa riwayat dan tanpa `initial_daily` → `model: null`, `forecast: []`, peringatan "Belum ada data penjualan.". `predicted`,
`lower`, `upper` dibulatkan 1 desimal dan tidak pernah negatif. Waktu hitung lokal (data simulasi):
12 seri × 120 hari ±0,2 dtk; 50 seri × 400 hari (batas maksimum) ±2,5 dtk. Di Vercel `sin1` (25 Okt):
import 224 ms, request 12 seri × 119 hari (±51 KB) 0,88–0,95 dtk dari Semarang termasuk jaringan, hasil identik dengan lokal.

`history` hanya berisi hari yang punya data dan tidak bertanda `tutup`. `start_date` = **hari setelah
tanggal data terakhir** (belum ada rekap sama sekali tapi ada perkiraan pemilik → hari ini, D-44). Contoh: rekap terakhir kemarin → prediksi mulai hari ini; setelah rekap hari ini
disimpan malam harinya → prediksi mulai besok. Halaman yang menampilkan "besok" memilih titik dengan
tanggal besok (WIB) dari hasil ini.

### 6.2 Model

| Kode | Model | Cara kerja |
|---|---|---|
| `ridge` | **Model utama (D-33).** Ridge regression (numpy, setara scikit-learn `StandardScaler` + `Ridge`; D-25), `alpha` dipilih per kategori dari 1 / 3 / 10 / 30 / 100 | Fitur (`forecasting/features.py`): one-hot hari dalam seminggu (7), one-hot **awal bulan** tgl 1–5 dan 6–10 (2), one-hot penanda hari (4), lag-7 (kosong → rata-rata minggu lalu), **rata-rata minggu lalu** (d−13…d−7), indeks tren (bulan sejak data pertama). Fitur distandarkan. < 14 baris latih → memakai `ma7` |
| `ma7` | Rata-rata 7 hari tercatat terakhir | **Cadangan** saat data < 28 hari, dan **pembanding** (`baseline_error_pct`) |

> `snaive` (pola minggu lalu) dihapus di D-33; hanya muncul di hasil lama sebelum 25 Okt.

Semua fitur hanya memakai nilai ≤ d−7, jadi satu model berlaku untuk horizon 1–7 tanpa prediksi rekursif
(prediksi tidak memakai prediksi). Hari tutup tidak ada di riwayat; lag dan rata-rata hanya memakai hari tercatat.
Hari stok habis tetap dipakai melatih apa adanya (D-30).

### 6.3 Model per kategori (D-33)

| Jumlah hari data | Model dipakai |
|---|---|
| < 7 | `ma7` + peringatan "data sangat sedikit" |
| 7–27 | `ma7` + peringatan "data belum cukup untuk machine learning (perlu 28 hari)"; akurasi diuji mulai 14 hari |
| ≥ 28 | `ridge`; `alpha` = WAPE backtest terkecil (seri → alpha lebih kecil). `ma7` tetap diuji sebagai pembanding |

Backtest: rolling origin pada hingga 14 titik asal terakhir (tanggal tercatat, kecuali yang paling akhir),
horizon 1…`horizon` request; hanya tanggal yang tercatat yang dinilai. Metrik **WAPE**
= Σ|aktual − prediksi| / Σ aktual × 100, ditampilkan sebagai "error rata-rata" (D-10).
Backtest Ridge semua alpha dihitung sekaligus (`ridge_backtest_pairs`): fitur dihitung sekali, standarisasi & Gram sekali
per titik asal; hasilnya identik dengan fit ulang per titik asal (dites, toleransi 1e-8). Catatan: alpha dipilih dari
backtest yang sama dengan yang dilaporkan, jadi `error_pct` Ridge sedikit optimis.

> Ambang 7 / 14 / 28 hari adalah asumsi awal dan boleh disesuaikan setelah melihat data nyata
> (catat sebagai keputusan baru).

### 6.4 Rentang Prediksi

Kuantil 10% dan 90% dari residual backtest model yang dipakai (Ridge: alpha terpilih), ditambahkan ke prediksi, minimal 0.
Jika residual < 10 titik, `lower` dan `upper` = `null` dan UI tidak menampilkan rentang.

### 6.5 Peringatan per seri

| Kondisi | Teks |
|---|---|
| < 7 hari data | "Data sangat sedikit (< 7 hari); prediksi memakai rata-rata sederhana." |
| 7–27 hari (`ma7`) | "Data belum cukup untuk machine learning (perlu 28 hari); sementara memakai rata-rata 7 hari." |
| < 14 hari | "Akurasi belum bisa diuji (< 14 hari data)." |
| Ada `censored_dates` | "Ada N hari stok habis; penjualan hari itu bisa lebih rendah dari permintaan, jadi prediksi bisa sedikit rendah." |

> **Catatan akurasi (data simulasi, 4 seed × 150 hari, 30 titik asal, horizon 5, vs permintaan sebenarnya):**
> geprek bakar ±19%, kategori ayam kecil (1–6 porsi/hari) 35–93% karena angkanya kecil dan acak. Untuk
> rekomendasi kg yang dipakai adalah **jumlah prediksi semua kategori ayam**, dan errornya jauh lebih kecil:
> **WAPE 14,0%**, rata-rata kurang 1,25 porsi/hari (kesalahan antarkategori saling menutup). T-19/T-20
> menampilkan error per kategori apa adanya. Angka simulasi, bukan data warung.

---

## 7. Rekomendasi Bahan Baku

Dihitung di `src/lib/inventory.ts` (`itemNeeds`) dari forecast tersimpan, untuk **semua item** (bahan & perlengkapan, D-36, D-41):

```
kebutuhan(i, d)  = Σ_kategori prediksi(kategori, d) × resep(kategori, i)        ← item di resep
                 = rata-rata pemakaian aktual/hari × jumlah hari                 ← item dipantau tanpa resep
rekomendasi(i)   = ceil( kebutuhan(i) × (1 + buffer_pct / 100) )
beli(i)          = ceil_kelipatan( max(0, rekomendasi(i) − stok_tersedia(i)) / isi_per_satuan_beli(i) )
```

`buffer_pct` default 10. Prediksi tidak dibulatkan sebelum dikalikan resep. Kelipatan beli 0,5 untuk kg/liter, 1 untuk
satuan beli lain (pack, pak, botol, …). `isi_per_satuan_beli` = rata-rata belanja 14 hari untuk item yang isinya tidak
tetap (ayam per kg, D-29), selain itu angka di pengaturan item. `stok_tersedia(i)` hanya untuk item dipantau, dari
**buku stok otomatis** (D-42): stok opname terakhir (≤ 60 hari) + belanja − pemakaian (rekap × resep, atau rata-rata
pemakaian) − food waste tercatat, sampai tanggal data terakhir (atau sampai stok opname terbaru bila sesudahnya); item
yang belum pernah dihitung mulai dari 0. Untuk total 7 hari stok dikurangkan sekali. Item yang tidak dipantau dianggap stok 0.

---

## 8. Keamanan & PIN

Sudah diimplementasikan (D-21). Lokasi: `src/lib/pin-token.ts`, `src/lib/pin.ts`, `src/actions/pin.ts`, `src/proxy.ts`.

- **Database:** RLS aktif tanpa policy publik. Client Supabase hanya di modul `server-only` (secret key).
- **Cookie `as_pin`:** nilai `"<exp>.<hmac>"`, hmac = HMAC-SHA256(`SESSION_SECRET`, `pin:<exp>:<APP_PIN>`);
  `httpOnly`, `secure` (production), `sameSite=lax`, berlaku 30 hari.
  Karena `APP_PIN` ikut ditandatangani, **mengganti PIN otomatis membuat semua perangkat masuk ulang**.
- **Proteksi berlapis:** `src/proxy.ts` (Next 16 menamai ulang `middleware` menjadi `proxy`, runtime Node) mengalihkan
  `/rekap`, `/waste`, `/pengaturan`, `/import` ke `/pin?next=…`. **Setiap Server Action tulis tetap memanggil
  `isPinVerified()`** — dokumentasi Next menegaskan proxy bukan satu-satunya pengaman.
- `pin-token.ts` **tidak boleh** mengimpor `server-only` (paket itu menolak dipakai di proxy).
- **Rate limit:** 5 percobaan salah per 15 menit per IP. Kunci = SHA-256(IP + `SESSION_SECRET`); IP asli tidak disimpan.
- **Fail-closed:** jika `pin_attempts` tidak bisa dibaca/ditulis (DB mati), PIN ditolak dengan pesan jelas.
- **`next`** setelah PIN hanya boleh ke halaman terproteksi di aplikasi ini (cegah open redirect).
- **Sesi habis saat mengisi form:** proxy memotong request Server Action → client (`useActionRunner`) menampilkan
  pesan + tombol "Masukkan PIN lagi"; data tidak tersimpan.
- **Ganti PIN:** ubah `APP_PIN` di Vercel lalu redeploy. Logout paksa tanpa ganti PIN: ganti `SESSION_SECRET`.
- **Python (rencana):** menolak request tanpa `X-Forecast-Secret` yang cocok; tidak memegang kredensial DB.
- **Dashboard tanpa PIN:** Beranda & Prediksi terbuka; keputusan akhir menunggu klien (Q-05).
- **`/status`:** hanya jumlah baris per tabel, `robots: noindex`, tidak di navigasi.

---

## 9. Environment Variables

| Nama | Dipakai di | Keterangan |
|---|---|---|
| `SUPABASE_URL` | Next.js server | URL project |
| `SUPABASE_SECRET_KEY` | Next.js server | Key server-side ("secret" / "service_role") |
| `APP_PIN` | Next.js server | PIN bersama, disarankan 6 digit |
| `SESSION_SECRET` | Next.js server | Penanda tangan cookie PIN + garam hash IP; ganti = semua perangkat logout |
| `FORECAST_URL` | Next.js server | URL fungsi Python. Lokal: `http://127.0.0.1:8000/api/forecast` (jalankan `py -3.12 api\forecast.py`). Di Vercel **boleh kosong**: otomatis `https://<VERCEL_PROJECT_PRODUCTION_URL>/api/forecast` (domain produksi, bukan URL deployment yang bisa terkunci Deployment Protection) |
| `FORECAST_SECRET` | Next.js server + Python | Secret bersama; sudah dicek `api/forecast.py` (kosong → 503). Next.js memakainya mulai T-18. Nilai di Vercel = `.env.local`; mengubahnya hanya lewat dashboard Vercel lalu **Redeploy** |

Tidak ada variabel `NEXT_PUBLIC_*`. Nilai asli hanya di `.env.local` (laptop Fillian) dan Vercel.

---

## 10. Akun, Deploy & Serah Terima

**Akun (D-09)**
- Satu Gmail AYAMSMART (idealnya dibuat tim klien dengan HP mereka). GitHub, Supabase, dan Vercel
  didaftarkan dengan email itu dan dikelola Fillian sampai pelunasan.
- 2FA memakai aplikasi authenticator; recovery code disimpan dan diserahkan saat serah terima.
- Fillian bekerja di VS Code lokal dengan git config **lokal repo** atas nama `ayamsmartdev` dan remote
  `https://ayamsmartdev@github.com/...`, agar commit author dan akun push = pemilik Vercel (lihat AGENTS.md §2).
- **Kondisi aktual:** GitHub `ayamsmartdev` login via Google (Gmail AYAMSMART); Vercel dan Supabase
  login via OAuth GitHub `ayamsmartdev`. Artinya **akun GitHub adalah kunci utama**: siapa pun yang
  menguasai GitHub (dan Gmail di belakangnya) menguasai Vercel dan Supabase. 2FA di GitHub dan Gmail wajib.
- Repo: `ayamsmartdev/Ayam-Smart` (public, D-15). Tidak boleh berisi secret maupun data nyata klien.

**Deploy:** push ke `main` → Vercel build otomatis. Region fungsi `sin1` (Singapura) diatur di `vercel.json`;
project Supabase juga di Singapura agar server dan database berdekatan.

**Batasan platform yang harus diingat**
- Vercel Hobby: deploy dari commit author yang bukan pemilik akun diblokir pada repo private. Repo ini
  public, tetapi commit tetap memakai identitas `ayamsmartdev` agar aman jika suatu saat dijadikan private.
- Vercel Hobby dibatasi untuk penggunaan non-komersial menurut fair use guidelines Vercel (D-13).
- Supabase Free: project di-pause setelah 1 minggu tidak aktif. Cek H-1 presentasi.

**Checklist serah terima**
- [ ] Pelunasan diterima
- [ ] Ganti password Gmail; serahkan Gmail + GitHub ke klien (Vercel & Supabase ikut karena login via GitHub)
- [ ] Cek tidak ada metode login lain milik Fillian di Vercel/Supabase (email/password tambahan, akun terhubung)
- [ ] Ganti nomor HP & email pemulihan Google ke milik klien; pastikan data Fillian tidak tersisa
- [ ] Reset 2FA ke perangkat klien; serahkan recovery code baru
- [ ] Rotasi `SESSION_SECRET`, `FORECAST_SECRET`; klien menentukan `APP_PIN` baru
- [ ] Logout semua sesi Fillian; hapus kredensial `ayamsmartdev` dari Git Credential Manager laptop Fillian
- [ ] Panduan singkat penggunaan diserahkan
- [ ] Clone untuk portofolio Fillian (izin klien sudah ada): tanpa `.env`, tanpa data klien di riwayat git

---

## 11. Keputusan

> Jangan menghapus entri. Perubahan = entri baru + tandai entri lama "digantikan oleh D-xx".

| ID | Tanggal | Keputusan | Alasan | Status |
|---|---|---|---|---|
| D-01 | 22 Okt 2026 | Next.js + TypeScript + Tailwind v4 murni, tanpa component library | Kustomisasi penuh per komponen; stack dikuasai developer | Berlaku |
| D-02 | 22 Okt 2026 | Supabase PostgreSQL sebagai database | Banyak perangkat harus melihat data yang sama; kasir belum ada sehingga aplikasi mengumpulkan data sendiri | Berlaku |
| D-03 | 23 Okt 2026 | Forecast di Python (numpy, scikit-learn) sebagai Vercel Function stateless | Ekosistem ML standar dan kredibel; batas bundle Python 500 MB cukup. Jika spike T-10 gagal → forecast pindah ke TypeScript tanpa mengubah kontrak §6.1 | Berlaku — spike T-10 lolos (lihat D-25 untuk dependency) |
| D-04 | 23 Okt 2026 | Forecast dihitung saat data berubah, hasil disimpan; dashboard hanya membaca | Menghindari cold start Python saat dashboard dibuka dan saat presentasi | Berlaku |
| D-05 | 23 Okt 2026 | Semua akses DB lewat server; RLS aktif tanpa policy publik | Aplikasi publik tanpa login; key di browser selalu bisa dilihat orang | Berlaku |
| D-06 | 23 Okt 2026 | Tanpa login; PIN bersama untuk aksi tulis | Mencegah orang yang tahu link mengubah data, tanpa sistem akun | Berlaku — diimplementasikan (D-21); persetujuan klien Q-05 masih ditunggu |
| D-07 | 23 Okt 2026 | Input = rekap harian per menu + import CSV, bukan sistem kasir | Kasir klien dibuat terpisah; rekap cukup untuk forecast harian | Berlaku |
| D-08 | 23 Okt 2026 | Data simulasi dipisah lewat kolom `dataset`, dikalibrasi dari estimasi pemilik, wajib berlabel | Riwayat data nyata belum ada; kejujuran saat presentasi | Berlaku |
| D-09 | 23 Okt 2026 | Semua akun atas nama AYAMSMART, dikelola Fillian sampai serah terima; commit pakai identitas AYAMSMART | Vercel Hobby tidak mendukung kolaborator pada repo private; serah terima cukup ganti kredensial | Berlaku |
| D-10 | 23 Okt 2026 | Metrik error = WAPE, ditampilkan sebagai "error rata-rata" | MAPE tidak terdefinisi saat penjualan 0 dan bias pada angka kecil | Berlaku |
| D-11 | 23 Okt 2026 | Forecast per menu per hari; bahan baku diturunkan lewat resep | Satu potong ayam dipakai beberapa menu; resep menangani menu "ayam saja" vs paket | Berlaku |
| D-12 | 23 Okt 2026 | Dokumentasi ramping: AGENTS, PRD, ARCHITECTURE, TASKS, STYLEGUIDE | Cukup untuk kontinuitas antar AI tanpa beban dokumen berlebih | Berlaku |
| D-13 | 23 Okt 2026 | Hosting Vercel Hobby (pilihan klien); risiko kebijakan non-komersial dicatat dan disampaikan ke klien | Biaya nol untuk tahap awal; plan menjadi keputusan klien setelah serah terima | Berlaku |
| D-14 | 23 Okt 2026 | UI hanya mode terang | Dipakai di warung/area terang; menghemat waktu sprint | Berlaku |
| D-15 | 23 Okt 2026 | Repo GitHub **public**. Konsekuensi: secret dan data nyata klien tidak pernah di-commit; hanya data simulasi di repo | Klien menyerahkan keputusan ke Fillian; AI bisa membaca repo langsung via raw GitHub (workflow sama dengan SmartWMS) | Berlaku |
| D-16 | 23 Okt 2026 | Cache Components dan Partial Prefetching Next.js 16 dimatikan (hapus `cacheComponents` & `partialPrefetching` dari `next.config.ts`) | Hampir semua halaman dinamis (cookie mode demo/PIN, data harus selalu terbaru); model caching baru menambah aturan Suspense/`"use cache"` tanpa manfaat berarti untuk tenggat 2 minggu | Berlaku |
| D-17 | 23 Okt 2026 | Tema visual: latar hangat Nasi → Langit, kaca ala iOS (`glass`, `glass-bar`), gradasi biru brand, aksen kriuk (keemasan) & sambal (merah), font Plus Jakarta Sans; detail di `STYLEGUIDE.md` | Permintaan klien/Fillian: minimalis, nyaman di mata, warm tapi cocok dengan gradasi biru, glassmorphism iOS. Warna aksen diambil dari dunia ayam geprek agar tidak terasa template | Berlaku |
| D-18 | 23 Okt 2026 | UI dibangun lebih dulu sebagai **pratinjau** dengan data simulasi (`lib/demo-data.ts`) dan forecast sementara TypeScript (`lib/preview-forecast.ts`: rata-rata hari yang sama 4 minggu, error = WAPE backtest 14 hari). Rute berbahasa Indonesia (`/prediksi`, `/bahan`, `/rekap`, `/waste`, `/pengaturan`, `/import`, `/lainnya`). Aksi simpan menampilkan pesan pratinjau yang jujur | Klien bisa melihat dan memberi masukan lebih awal (Agile). Forecast sementara tidak menggantikan D-03; kontrak §6.1 tetap. Setelah Supabase & Python siap, sumber data diganti tanpa mengubah halaman | Selesai — semua halaman memakai data tersimpan (D-32, D-35); hanya Import yang masih berupa template (T-23) |
| D-19 | 23 Okt 2026 | Rendering & lokasi: halaman pratinjau **statis ISR** (`revalidate = 60` di layout) + `loading.tsx` + `FreshnessGuard` (muat ulang sekali jika tanggal halaman ≠ tanggal WIB di perangkat); region fungsi Vercel `sin1` | Sebelumnya `force-dynamic` + region default `iad1` (Washington): tiap tap tab ±0,9 dtk (uji jeda 300 ms). Sesudah: ±0,1–0,2 dtk karena halaman di-prefetch penuh dari CDN. Saat halaman membaca cookie/Supabase dan jadi dinamis: pertahankan `loading.tsx`, region `sin1`, dan kueri seringan mungkin | Berlaku |
| D-20 | 23 Okt 2026 | Prioritas "Rekap harian live" (DB, PIN, rekap, kelola menu/bahan/resep/setelan) **sebelum** spike Python | Data nyata adalah bottleneck; tiap hari tanpa rekap = data hilang. Forecast pratinjau cukup untuk demo sementara | Berlaku |
| D-21 | 23 Okt 2026 | PIN memakai `src/proxy.ts` (Next 16) + `isPinVerified()` di setiap Server Action; cookie HMAC ikut menandatangani `APP_PIN`; rate limit dengan IP di-hash; fail-closed | Proxy hanya pengecekan cepat (sesuai dok Next 16); ganti PIN harus mencabut semua sesi; tidak menyimpan data pribadi | Berlaku |
| D-22 | 23 Okt 2026 | Aturan data rekap & master: simpan semua menu aktif termasuk 0; tutup = hapus rekap + tag `tutup`; rentang 30 hari; hanya `live`; menu/bahan berhistori dinonaktifkan, bukan dihapus; satuan bahan dikunci bila dipakai | Membedakan "terjual 0" vs "belum direkap"; menjaga riwayat penjualan & arti takaran resep | Berlaku |
| D-23 | 23 Okt 2026 | Validasi input manual di server (`clean*Input`), tanpa zod | Skema input kecil & sederhana; menghindari dependency tambahan. Menggantikan rencana zod di §2 awal | Berlaku |
| D-24 | 23 Okt 2026 | Pola UI kelola data: `useActionRunner` untuk semua aksi; error saat dialog terbuka tampil DI DALAM dialog (`DialogError`); form dengan status "belum disimpan" wajib `useLeaveGuard`; `ConfirmDialog.onClose` hanya terpicu oleh pengguna | Ditemukan saat testing: toast tertutup lapisan modal, dan perpindahan antar-dialog membatalkan dialog baru | Berlaku |
| D-25 | 23 Okt 2026 | Runtime forecast **hanya numpy**: Ridge (standarisasi + penalti, intercept tidak dipenalti) ditulis di `forecasting/models.py` dan dibuktikan identik dengan scikit-learn lewat `tests/test_models.py` (toleransi 1e-8); scikit-learn hanya dependency dev. Tanpa FastAPI (kelas `handler` bawaan). Fungsi di folder `/api`, bukan Vercel Services | Hasil prediksi sama, tetapi paket 264 → 69 MB dan import lokal ±1 dtk → ±0,14 dtk. Spike di Vercel (`sin1`): import 217 ms, fit 40 ms (pertama) / 1,1 ms, request 0,15–0,19 dtk dari laptop Fillian. `/api` stabil; Services masih beta & perlu ubah struktur (jadi cadangan). Melengkapi D-03 | Berlaku |
| D-26 | 24 Okt 2026 | **Rekap per kategori menu** (±12 baris), bukan per menu (41), ditambah **stok ayam dada harian** (potong disiapkan & sisa masuk freezer, tabel `daily_stock`). Kategori disimpan di tabel `menus` (+ kolom `description` untuk isi varian) | Klien tidak punya catatan penjualan ("dilihat dari habisnya bahan"); 41 baris dari ingatan rawan asal isi. Per menu ±1 porsi/hari → prediksi tidak stabil; per kategori angkanya besar (geprek bakar ±28/hari). Indikator sukses klien = stok ayam. Tabel `menus` dipakai ulang agar resep, rekap, forecast tidak berubah. Detail varian bisa didapat nanti dari export platform online/kasir | Berlaku; bagian "potong disiapkan" digantikan D-29 |
| D-27 | 24 Okt 2026 | Ayam dihitung **per kg dada**: setelan `pieces_per_kg` (default 9) menggantikan potong per ekor; rekomendasi beli = (rekomendasi potong − sisa freezer) ÷ potong per kg, dibulatkan ke atas per 0,5 kg | Klien hanya membeli dada per kg di pasar, 1 kg = 9–10 potong (Q-03). Angka 9 = batas bawah agar tidak kekurangan. Pembulatan 0,5 kg = asumsi satuan beli di pasar, bisa diubah | Diubah sebagian oleh D-28 (potong per kg pindah ke tiap bahan) |
| D-28 | 24 Okt 2026 | **Potong per kg dan stok freezer per bahan**, bukan global: `ingredients.pieces_per_kg` (wajib jika dibeli per kg) dan `daily_stock.ingredient_id`. Setelan global `pieces_per_kg` dihapus (0003) | Diusulkan saat review: jika kelak ada menu paha/sayap, satu angka global membuat rekomendasi kg salah tanpa peringatan. Dibuat sebelum ada data stok dan sebelum form stok (K4), jadi hampir tanpa biaya. Warung yang hanya memakai dada tetap melihat satu baris | Diganti D-36 (isi per satuan beli per item; `pieces_per_kg` dihapus di 0006) |
| D-29 | 24 Okt 2026 | Stok dicatat sesuai yang penjual tahu: **belanja** (kg + jumlah potong opsional, bisa disimpan kapan saja) dan **sisa masuk freezer** saat tutup; sistem menghitung tersedia → sisa seharusnya (dari rekap × resep) → **selisih** ("tidak tercatat: food waste, dipakai sendiri, atau salah hitung rekap"). Potong/kg pengaturan jadi perkiraan cadangan; rekomendasi memakai rata-rata 14 hari. Warung tutup tidak menghapus stok. Hanya ayam (bahan dibeli per kg); bahan lain di luar scope | Klien menghitung "dari habisnya bahan" dan tidak menghitung potong yang disiapkan. Ukuran ayam berubah tiap hari (1 kg bisa 8–10 potong), jadi angka tetap di pengaturan memicu selisih palsu; jumlah potong asli opsional agar belanja tetap tercatat walau tidak dihitung. Selisih mengukur indikator sukses klien ("stok ayam") tanpa input tambahan. Diputuskan bersama Fillian | Berlaku untuk semua item dipantau; batasan "hanya ayam" digantikan D-36 |
| D-30 | 24 Okt 2026 | Forecast v1 (T-17): fitur Ridge ditambah **awal bulan** (tgl 1–5, 6–10) dan rata-rata minggu lalu; semua fitur ≥ d−7 sehingga horizon 1–7 tanpa rekursi. **Hari stok habis tetap dipakai melatih apa adanya** (tidak dibuang, tidak diimputasi); dikirim sebagai `censored_dates` hanya untuk peringatan | Klien: "hari rame awal bulan". Soal stok habis diuji pada data simulasi (8 seed × 150 hari, 30 titik asal terakhir, horizon 5, dibandingkan dengan **permintaan sebenarnya**): total porsi ayam Ridge WAPE 14,9% (apa adanya) vs 15,3% (buang hari habis) vs 14,9% (imputasi); pipeline lengkap 15,5% vs 15,5% (imputasi). Geprek bakar: 17,8% vs 17,7%. Membuang hari habis **lebih buruk** karena hari habis justru hari ramai (usulan awal dibatalkan); imputasi hanya membantu tipis dan tidak konsisten, jadi tidak sebanding dengan kerumitannya. Semua cara masih kurang ±2 porsi/hari; diatasi lewat cadangan % di rekomendasi. Angka ini dari simulasi, ulangi setelah data asli ±4 minggu | Berlaku |
| D-36 | 19 Nov 2026 | **Stok umum untuk semua jenis item**, bukan hanya ayam (permintaan klien: dipakai berbagai UMKM, termasuk perlengkapan seperti styrofoam). Tiap item di `ingredients` punya **satuan stok** (resep/sisa/waste), opsional **satuan beli** teks bebas + **isi per satuan beli** (ayam 9 potong/kg, styrofoam 50 pcs/pak), tanda **isi tidak tetap** (isi asli boleh dicatat saat belanja, rekomendasi memakai rata-rata 14 hari = perilaku ayam D-29), tanda **dipantau** (kartu stok), dan **jenis** bahan/perlengkapan. `daily_stock` memakai `bought_qty` (satuan beli) / `bought_units` (isi asli, satuan stok) / `leftover` (satuan stok), numeric 0–100.000. Rumus harian D-29 berlaku untuk semua item; beli dibulatkan ke 0,5 untuk kg/liter dan ke 1 untuk satuan beli lain; item dipantau **tanpa resep** (kantong, tisu) memakai rata-rata pemakaian aktual (tersedia − sisa) ≥ 3 hari. Logika murni di `src/lib/inventory.ts` + `units.ts`. Migrasi pola *expand/contract*: 0005 menambah kolom + menyalin data ayam tanpa menghapus kolom lama; 0006 menghapus `is_chicken`, `pieces_per_kg`, `bought_kg`, `bought_pieces`, `leftover_pieces` setelah semua halaman pindah. Multi-UMKM dalam satu aplikasi (akun/tenant) **tidak** termasuk | Satuan beli bebas karena tiap UMKM beda (pak, dus, ikat, renteng). Perlengkapan sering dipakai sebagian porsi saja (dibungkus vs makan di tempat) → takaran resep boleh pecahan rata-rata (0,6 per porsi), selisih menyerap variasinya. Expand/contract karena lokal & production memakai database yang sama: kode baru bisa dites tanpa merusak production. Diuji: 7.000 kasus acak hasil ayam identik dengan rumus lama; migrasi diuji di PostgreSQL 16 (dua kali jalan, data tersalin utuh, aturan menolak isian salah). Diputuskan bersama Fillian | Tahap 1/3 (data & rumus); halaman memakai kolom baru di tahap 2 |
| D-37 | 7 Des 2026 | **Satu dataset aktif untuk seluruh aplikasi**, bawaan `demo` (data contoh dari `scripts/generate_demo_data.py`); semua halaman membaca DAN menulis dataset itu (rekap, stok, waste, forecast). Pilihan Simulasi/Data warung, `SimulasiBadge`, dan teks "simulasi" di UI dihapus. Ganti ke `live` lewat env `APP_DATASET` tanpa ubah kode. Data `live` tetap terpisah dan tidak disentuh | Klien (UMKM) belum bersedia mengisi data harian; aplikasi diposisikan sebagai prototipe/konsep, jadi diperagakan dengan data contoh yang konsisten di semua halaman. Tetap tidak mencampur `demo` dan `live`. Catatan: dalam proposal/presentasi, angka dari aplikasi tidak disebut sebagai hasil nyata warung. Diputuskan Fillian | Berlaku (T-44) |
| D-38 | 7 Des 2026 | **Satuan pakai jadi teks bebas** seperti satuan beli (0006): huruf kecil, 1–20 karakter, dengan pilihan cepat (sachet, potong, pcs, botol, cup, gram, ml, …). Boleh desimal hanya satuan berat/volume (gram, kg, ml, liter, …); lainnya bilangan bulat (`units.ts`). Pengaturan item di Menu & resep: jenis bahan/perlengkapan, satuan pakai, "dibeli dalam kemasan lain" (satuan beli + isi), "isinya tidak selalu sama", "pantau stok". Satuan pakai dikunci bila item sudah dipakai di resep/waste/stok; satuan beli dikunci bila sudah ada belanja (isi boleh diubah). Selama transisi, `is_chicken`/`pieces_per_kg` diisi selaras (potong + kg + isi tidak tetap + dipantau + isi bulat 1–20) agar Beranda/Waste lama tetap benar | Daftar satuan tetap di 0005 tidak memuat satuan UMKM lain (contoh klien: saos per sachet, beli per pack isi 15). Yang perlu diketahui sistem hanya boleh-tidaknya desimal | Berlaku (T-43 tahap 2b-1) |
| D-39 | 7 Des 2026 | **Optimasi performa tahap 1, tanpa mengubah alur/hasil:** (1) query yang tidak saling bergantung dijalankan bersamaan (Beranda/Prediksi/Bahan: data master + forecast bersamaan dengan tanggal data terakhir; Bahan: kartu stok bersamaan dengan rekomendasi; Waste: resep & penjualan bersamaan dengan daftar item; stok bahan: 3 query sekaligus); (2) grafik Beranda (Recharts ±360 KB) dimuat belakangan lewat `next/dynamic` (`ssr:false`, placeholder setinggi grafik); (3) `experimental.staleTimes.dynamic = 30` di `next.config.ts`: halaman yang baru dibuka disimpan 30 dtk di perangkat, dibersihkan otomatis oleh Server Action + `revalidatePath` | Scan: region `sin1` = Supabase, index lengkap, data kecil, hitung forecast 0,06–0,16 dtk → bukan penyebab. Diuji end-to-end lokal (PostgreSQL + PostgREST + Python forecast, data sama dengan production): 9/9 halaman isinya identik dengan sebelum optimasi; pindah ke halaman yang baru dibuka ±380 → 76–100 ms; simpan rekap → Beranda langsung angka baru (498 → 499 → 498). Tahap 2 (setelah pitching): forecast setelah respons simpan rekap (`after()`), cache data master | Berlaku (T-45) |
| D-40 | 9 Des 2026 | **Panel "Saran hari ini" di Beranda (masukan coaching/dosen: sistem harus membantu mengambil keputusan, termasuk risiko kekurangan/kelebihan stok).** Saran berbasis aturan, dihitung murni dari `DashboardSnapshot` yang sudah dimuat (`lib/advice.ts`), tanpa query tambahan; maks. 4 butir, urutan: risiko ayam kurang → food waste ≥ 5% → tidak tercatat ≥ 3 potong → besok ramai/sepi (±15% dari rata-rata 7 hari) atau seperti biasa → hari paling ramai minggu ini → sisa freezer ≥ 50% kebutuhan → penjualan turun ≥ 15% → stok aman. Risiko kurang = (sisa + rencana beli) di bawah kebutuhan saat penjualan setinggi batas atas kisaran (lebar kisaran antar kategori digabung akar jumlah kuadrat); kekurangan < max(3 potong, 5%) dianggap aman | Saran harus bisa dipertanggungjawabkan dari angka yang terlihat (tanpa model baru) dan tidak memperlambat Beranda. Diuji end-to-end lokal: 8 halaman lain identik, Beranda hanya bertambah panel, waktu respons sama | Berlaku (T-46); aturan dibuat umum untuk semua item di D-41 (sisa freezer → "tidak perlu beli") |
| D-41 | 9 Des 2026 | **Bahan & Beranda untuk semua item (T-43 tahap 2b-2 + tampilan tahap 2).** (1) Rekomendasi beli semua item dalam **satuan beli** (7 kg, 2 pack, 1 pak), dikelompokkan bahan baku / perlengkapan; (2) kartu stok untuk **semua item dipantau**: belanja dalam satuan beli (+ isi asli opsional bila isinya tidak tetap), **sisa stok** boleh campuran kemasan utuh + satuan pakai (2 pack + 3 sachet); kata "freezer" diganti "sisa stok" / "stok tersedia"; (3) **stok berjalan**: sisa tidak wajib dihitung setiap hari — angka yang dipakai = hitungan terakhir + belanja − pemakaian (tampil "±" / "perkiraan"; disempurnakan jadi buku stok + stok opname di D-42); (4) Beranda: kartu utama = daftar belanja (jumlah item + 5 item teratas), statistik "Food waste" (jumlah catatan + item dengan tingkat tertinggi) dan "Selisih stok" (jumlah item yang selisihnya ≥ 3 biji / 5% pemakaian); saran hari ini memakai semua item; (5) baca stok dari kolom 0005, baris yang ditulis versi lama (kolom 0005 kosong) dibaca dari kolom lama; simpan menulis kolom 0005 + kolom lama untuk item ayam (masa transisi); forecast membaca sisa dengan cara yang sama. `stock.ts` & `recommend.ts` dihapus | Klien: sistem harus umum (saos, mayones, styrofoam tidak masuk freezer), Beranda terlalu fokus ayam; coaching: tampilan lebih visual, teks dikurangi. Angka ayam identik dengan versi sebelumnya (7 kg besok; kartu 6 Des 51/50/1, lebih 9 potong). Diuji end-to-end lokal: Prediksi/Rekap/Waste/Pengaturan/Lainnya/Import identik, simpan stok 4 item (desimal koma, sisa campuran, kolom lama ayam) lalu muat ulang cocok | Berlaku (T-43) |
| D-42 | 9 Des 2026 | **Stok otomatis + stok opname kapan saja.** Sehari-hari pengguna hanya mengisi **belanja** (satu isian per item, tombol "Isi sesuai rekomendasi" mengisi kolom kosong dengan rekomendasi beli); stok berkurang sendiri dari rekap porsi × resep (item tanpa resep: rata-rata pemakaian bila ada) dan food waste tercatat. **Stok opname** = mode terpisah di kartu stok, dipakai kapan pun pengguna mau (boleh sebagian item): isi hasil hitung (campuran kemasan + satuan), sistem menampilkan perkiraan vs hitungan → kurang/lebih; hitungan menjadi titik awal baru. Buku stok (`stockLedger`/`itemLedger`) membaca 60 hari; item yang belum pernah dihitung mulai dari 0 (stok awal = stok opname pertama, tanpa selisih). Selisih stok di Beranda = Σ selisih stok opname 7 hari (waste sudah dikurangkan di perkiraan, jadi angkanya sama dengan rumus D-29 untuk item yang dihitung harian). Saran "Waktunya stok opname" bila item dipantau belum dihitung > 7 hari. Halaman Food waste dibuat umum: jumlah catatan 7 hari + 3 bahan dengan tingkat terbuang tertinggi, grafik jumlah catatan per hari yang bisa dipencet (HP) / disorot (desktop) untuk melihat isinya | Masukan Fillian sebagai pengguna: input stok terlalu banyak; stok sudah terpotong otomatis dari penjualan × resep. Pola umum gudang/toko: stok perpetual dari transaksi + stok opname berkala. Risiko: perkiraan melenceng bila waste/pemakaian sendiri tidak dicatat atau porsi tidak sesuai resep → mitigasi pengingat stok opname. Angka ayam tetap sama (besok 7 kg; 6 Des lebih 9 potong). Diuji end-to-end lokal: isi sesuai rekomendasi, simpan belanja, stok opname (stok awal, campuran 2 pack + 7 sachet), Beranda ikut berubah; tooltip grafik waste di HP (pencet/pencet lagi) dan desktop (sorot) | Berlaku (T-43) |
| D-43 | 9 Des 2026 | **Semua item dipantau secara bawaan + urutan belanja paling mendesak + riwayat waste bertingkat.** (1) Migrasi `0007_pantau_semua.sql`: `track_stock` bawaan true dan semua item lama dipantau; form item baru bawaan "Pantau stok" aktif (tetap bisa dimatikan untuk pengecualian). (2) `rankNeeds`: daftar belanja (Beranda, rekomendasi Bahan, kartu Belanja) diurutkan: perlu dibeli dulu, mulai dari stok ÷ kebutuhan/hari terkecil (kebutuhan dari prediksi, jadi hari ramai ikut menaikkan); label **Menipis** bila stok > 0 tapi kurang dari kebutuhan sehari (stok 0 tidak ditandai: bisa habis, bisa belum dicatat); di kartu Belanja item yang stoknya cukup dilipat "Stok cukup (n item)". (3) Riwayat Food waste bawaan 7 hari, pilihan 30 hari, atau rentang tanggal sendiri (`?dari=&sampai=`, maks. 1 tahun; > 30 hari dibaca terpisah dan hanya dilihat, karena ubah/hapus dibatasi 30 hari). (4) Saran "risiko kurang" memakai stok sebenarnya (bukan `stockUsed` yang dibatasi setinggi rekomendasi). (5) Data contoh opsional `supabase/seed/stok_contoh.sql` (dataset demo): belanja & dua stok opname 21 hari untuk item yang belum punya catatan stok, dihitung dari rekap × resep + waste | Item tidak dipantau dianggap stok 0 → rekomendasi beli penuh tiap hari (kecap 1 botol). Sejak D-42 memantau tidak menambah beban. Masukan Fillian: urutkan yang menipis / besok ramai; riwayat waste cukup 7 hari, lebih panjang bila diminta | Berlaku (T-43) |
| D-44 | 9 Des 2026 | **Kesiapan data untuk pengguna baru tanpa riwayat (pertanyaan coaching: "kapan data siap bila mulai dari 0?").** (1) Pemilik boleh mengisi **perkiraan porsi per hari** per kategori di Menu & resep (`menus.initial_daily`, migrasi 0008); simpan perkiraan memicu hitung prediksi. (2) Forecast (`series[].initial_daily`): 0 hari data → prediksi = perkiraan pemilik (`awal`); 1–6 hari → dicampur rata-rata data nyata dengan bobot n/7 (`campuran`); ≥ 7 hari perkiraan diabaikan (alur lama: rata-rata 7 hari, uji akurasi di hari ke-14, Ridge di hari ke-28). Tanpa rekap sama sekali prediksi mulai hari ini. (3) Kartu **Kesiapan data** 0–28 hari (tahap: mulai, hari 7 data sendiri, hari 14 akurasi diuji, hari 28 machine learning) di Beranda selama < 28 hari dan selalu di Prediksi. (4) Beranda pengguna baru: dua langkah awal (Menu & resep + rekap); setelah ada prediksi dari perkiraan, daftar belanja langsung tampil walau belum ada rekap. Tidak memakai "data UMKM sejenis" sebagai titik awal karena data nyata semacam itu tidak ada | Jawaban untuk dosen: bisa dipakai sejak hari pertama dengan perkiraan pemilik, akurasi terukur mulai hari ke-14, machine learning penuh mulai hari ke-28; UMKM lama melompat lewat import data kasir (T-23). Diuji end-to-end lokal di dataset `live` kosong: sambutan → isi perkiraan 28 porsi di Menu & resep → prediksi diperbarui, daftar belanja 8 item, kesiapan 0/28 → 3 hari rekap → campuran (24,6 + 33 = 58 porsi), kesiapan 3/28. Dataset demo (119 hari) tidak berubah selain kartu kesiapan di Prediksi; 92 tes Python lulus | Berlaku |
| D-45 | 9 Des 2026 | **Rapikan teks & angka (paket C, masukan coaching "terlalu banyak tulisan / angka").** Prinsip bertingkat: depan = satu tanda kepercayaan, detail di balik tombol. (1) **Tanda akurasi** (`AccuracyBadge`): Akurat ≤ 15%, Cukup akurat ≤ 30%, Kurang akurat > 30% (batas pilihan kami untuk penjualan harian warung, bukan standar baku). Beranda memakai **error gabungan** semua kategori (`combinedErrorPct`: meleset per kategori dalam porsi digabung akar jumlah kuadrat ÷ total porsi; anggapan naik-turun antar kategori tidak selalu bersamaan; data demo ±9%). Per kategori di Prediksi dinilai yang lebih baik dari % dan porsi/hari (≤ 1 porsi akurat, ≤ 3 cukup) supaya kategori kecil (2 porsi/hari, meleset 1,6 = 81%) tidak terlihat buruk hanya karena persennya. (2) Prediksi: panel "Seberapa bisa dipercaya" (tanda + porsi/hari + pembanding cara biasa + peringatan); penjelasan model, angka error, data, dan faktor di balik "Cara angka ini dihitung". (3) Bahan: item yang stoknya cukup dilipat "Stok cukup (n item)". (4) Teks dipangkas: Rekap, Waste (grafik, form), Lainnya, Import (teks "setelah database tersambung" yang sudah tidak benar), Beranda (catatan kaki), Menu & resep (label "Dipantau" hanya untuk pengecualian "Tidak dipantau"; "1 kg = 1.000 gram" tidak ditulis). Jumlah kata: Prediksi 191 → 115, Bahan 384 → 248, Beranda 229 → 209 | Error gabungan adalah perkiraan; dicek ulang dengan prediksi tersimpan vs penjualan nyata setelah aplikasi dipakai beberapa minggu (riwayat prediksi baru ada sejak 7 Des) | Berlaku |
| D-35 | 26 Okt 2026 | Food waste (T-21) disimpan ke `food_waste` tanpa migrasi; halaman Waste **selalu data warung** (seperti Rekap), Beranda memakai waste dataset yang tampil. Ayam terbuang dihitung dari catatan bahan ayam + porsi × resep; "tidak tercatat" = selisih stok − waste ayam tercatat. Data simulasi ikut punya waste: sebagian ayam "tidak tercatat" (binomial 70%) dicatat sebagai porsi geprek bakar tidak laku / dada rusak, + kentang tidak laku 10% hari, dengan RNG terpisah sehingga penjualan & stok seed 42 tidak berubah. Modul pratinjau `demo-data.ts`, `preview.ts`, `preview-forecast.ts` dihapus | Waste adalah bukti dampak (PRD G4, poin "efisiensi & keberlanjutan" klien). Mengurangkan waste dari selisih memisahkan pemborosan yang tercatat dari yang benar-benar hilang. Waste simulasi ≤ ayam tidak tercatat menjaga stok demo tetap konsisten | Berlaku |
| D-34 | 25 Okt 2026 | **Rekap hanya rekap porsi**: kartu stok ayam pindah ke halaman **Bahan** (bersama rekomendasi beli, dengan navigasi tanggal sendiri), kartu Prediksi + Hitung ulang hanya di halaman **Prediksi**. `saveRekap` tidak lagi menerima stok. Bahan tetap bisa dilihat tanpa PIN; bagian catat stok minta PIN | Penjualan kemungkinan masuk dari kasir Ketoko (import), jadi Rekap jadi cadangan; pengguna cukup ke Bahan untuk belanja & sisa tanpa membuka Rekap. Rekomendasi "beli X kg" bersebelahan dengan isian "Dibeli … kg". Usulan Fillian | Berlaku |
| D-33 | 25 Okt 2026 | **Ridge jadi model utama** untuk setiap kategori dengan ≥ 28 hari data; `alpha` dipilih per kategori lewat backtest (1/3/10/30/100). `ma7` hanya cadangan (< 28 hari) dan pembanding yang ditampilkan ("cara biasa"). `snaive` dan aturan "seri < 1 poin → model sederhana" dihapus. Response menambah `baseline_error_pct`, `alpha`, `factors`; halaman Prediksi menampilkan "Faktor yang dipelajari" (|pengaruh| ≥ maks(0,5 porsi, 5% rata-rata prediksi)) | Klien meminta machine learning yang belajar dari pola historis (hari, tanggal, kondisi); aturan lama sering memilih rata-rata 7 hari sehingga ML "tidak terlihat". Uji di simulasi 120 hari: dengan alpha per kategori, Ridge ≤ rata-rata 7 hari di 10/12 kategori (mis. geprek bakar 18,8% vs 18,9%, spesial 53,3% vs 74,6%); kalah tipis di lele 49,0% vs 44,9% dan bakso 47,0% vs 45,6% (non-ayam, ±0,15 porsi/hari). Diputuskan Fillian | Berlaku; mengganti bagian pemilihan model D-10 (metrik WAPE tetap) |
| D-32 | 25 Okt 2026 | Mode tampilan demo/live (T-25) lewat cookie per browser, **tanpa PIN** (hanya pilihan tampilan, tidak menulis database); default otomatis `live` bila rekap warung ≥ 14 hari, selain itu `demo`. Beranda/Prediksi/Bahan jadi `force-dynamic` (membaca cookie + database). Label Simulasi pindah dari kerangka aplikasi ke kartu mode di tiap halaman (Waste tetap berlabel Simulasi) | Data warung belum terkumpul (rekap belum mulai, kasir Ketoko belum dipakai); demo 4 Nov perlu tampilan lengkap yang jujur berlabel. 14 hari = ambang uji akurasi (§6.3). Menggantikan rencana "default live + tawarkan demo". Konsekuensi: halaman ini tidak lagi ISR (D-19), jadi sedikit lebih lambat dibuka | Digantikan D-37 |
| D-31 | 25 Okt 2026 | Integrasi forecast (T-18): dihitung **langsung di action simpan rekap** (ditunggu, bukan latar belakang); horizon **7**; ringkasan per kategori (model, error, hari data, peringatan) di `forecast_runs.summary` tanpa migrasi; run disimpan 30 hari; gagal = run `failed` + pesan, rekap tidak terpengaruh; `FORECAST_URL` di Vercel boleh kosong (pakai domain produksi) | Ditunggu: hasil/pesan gagal langsung terlihat dan pasti selesai (proses latar belakang bisa terpotong saat halaman ditutup); biaya ±1 dtk per simpan. Horizon 7 = besok + seminggu untuk Beranda/Bahan; waktu hitung tetap ±1 dtk. Skema 0001 sudah punya `summary jsonb`, jadi tidak perlu migrasi baru. Domain produksi dipakai karena URL deployment bisa diproteksi Vercel | Berlaku |

---

## 12. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Python di Vercel bermasalah (rute, ukuran, cold start) | Forecast tidak jalan | **Teratasi:** spike T-10 lolos (D-25). Sisa risiko: rute `/api/*` diambil alih folder `/api` → jangan buat `src/app/api/` |
| Data nyata sangat sedikit | Forecast tidak bermakna | Baseline + peringatan; mode demo terkalibrasi; error ditampilkan jujur |
| Materi klien (menu, resep) terlambat | Rekomendasi tidak bisa dihitung | Menu & resep contoh sementara, bisa diubah di Pengaturan |
| Supabase ter-pause | Aplikasi error saat presentasi | Input harian menjaga aktivitas; cek H-1 |
| Zona waktu salah | Data masuk ke tanggal yang salah | Helper `date.ts` wajib; tidak memakai tanggal UTC |
| Scope bertambah di tengah sprint | Jadwal mundur | Perubahan masuk backlog `TASKS.md`, diprioritaskan di demo sprint |

| hapus aja ini perubahan cuma mau pamer lewat commit -m wkwk