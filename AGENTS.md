# AGENTS.md — AYAMSMART

> Aturan kerja untuk semua sesi pengembangan AYAMSMART antara Fillian dan AI (Claude atau AI lain).
> Terakhir diupdate: 23 Oktober 2026
>
> **AI baru / sesi baru:** baca file ini sampai habis sebelum mengerjakan apa pun. File ini plus
> dokumen di urutan baca (§1) cukup untuk melanjutkan tanpa bertanya ulang ke Fillian.

---

## 0. Ringkasan Proyek

Aplikasi web untuk UMKM ayam geprek: rekap penjualan harian per menu, dashboard analytics,
forecast permintaan 5 hari ke depan (machine learning), rekomendasi bahan baku, dan pencatatan
food waste. Dipakai di **HP dan tablet, portrait dan landscape**, dari lebih dari satu perangkat.
Tanpa login; aksi yang mengubah data dilindungi **PIN bersama**.

- **Developer:** Fillian
- **Klien:** Tim AYAMSMART (kontak: Julius)
- **Tenggat:** aplikasi siap dipakai untuk presentasi **4 November 2026**
- **Metode:** Agile, 3 sprint (lihat `docs/TASKS.md`)

---

## 1. Urutan Baca di Awal Sesi

1. `AGENTS.md` (file ini), termasuk **§11 Kondisi Terkini**
2. `docs/ARCHITECTURE.md` **§11 Keputusan** (wajib), lalu bagian lain yang relevan dengan task
3. `docs/TASKS.md`: sprint aktif dan log terakhir
4. `docs/PRD.md` jika task menyentuh fitur atau kriteria penerimaan
5. `docs/STYLEGUIDE.md` jika task menyentuh UI

Jangan bertanya ke Fillian hal yang sudah dijawab di dokumen-dokumen ini.

---

## 2. Akses Repo

Repo **PUBLIC** milik akun GitHub AYAMSMART: **`ayamsmartdev/Ayam-Smart`**
(`https://github.com/ayamsmartdev/Ayam-Smart`). Status public disetujui klien (D-15).

AI membaca file langsung dari GitHub. **Fillian tidak perlu melampirkan file manual.**

| # | Metode | Kapan dipakai |
|---|---|---|
| 1 | `curl https://raw.githubusercontent.com/ayamsmartdev/Ayam-Smart/main/{path}` | Baca 1 file spesifik **(default)** |
| 2 | `curl https://api.github.com/repos/ayamsmartdev/Ayam-Smart/contents/{path}` | Lihat daftar file dalam 1 folder |
| 3 | `git clone --depth 1 https://github.com/ayamsmartdev/Ayam-Smart.git` | **Last resort**, jika butuh banyak file sekaligus |

- **Hanya baca file yang relevan** dengan task. Jangan membaca seluruh repo secara spekulatif.
- Dalam satu sesi, file yang sudah dibaca tidak perlu dibaca ulang kecuali Fillian sudah commit perubahan.
- AI tetap **read-only**. Semua write/push dilakukan Fillian.
- Fillian bekerja di **VS Code lokal** (bukan Codespace) di branch `main`.
  Perubahan baru terlihat oleh AI setelah di-push. Jika `curl` belum menunjukkan perubahan terbaru,
  tanyakan apakah sudah di-push (cache raw GitHub bisa tertunda beberapa menit).
- **Karena repo public:** jangan pernah commit secret, file `.env*` (kecuali `.env.example`), atau
  **data penjualan/waste nyata milik klien** (CSV, seed, dump SQL, screenshot berisi data). Data nyata
  hanya ada di Supabase. File di repo hanya boleh berisi data simulasi.
- **Semua commit wajib memakai identitas akun `ayamsmartdev`** supaya rapi dan deploy Vercel tidak
  bermasalah. Repo ini memakai git config **lokal** (bukan global) dan remote dengan username:
  ```bash
  git config user.name "ayamsmartdev"
  git config user.email "<email akun ayamsmartdev>"
  git remote set-url origin https://ayamsmartdev@github.com/ayamsmartdev/Ayam-Smart.git
  ```
  Cek sebelum push: `git log -1 --format="%an <%ae>"`. Jangan pernah mengubah git config global.

---

## 3. Output & Git Workflow

- AI **hanya generate file** untuk di-download/apply manual oleh Fillian via VS Code.
- **Fillian yang menjalankan semua git command** (`git add`, `commit`, `push`). AI cukup memberi commit message.
- Format commit message: **1 baris judul + bullets ringkas**.
- Output file selalu disajikan dalam tabel:

  | File Generated | Lokasi di Repo | Status |
  |---|---|---|
  | `page.tsx` | `src/app/input/page.tsx` | new / replace |

---

## 4. Pola Kerja: Present → Test → Lanjut

AI **tidak boleh lanjut ke langkah berikutnya** tanpa konfirmasi Fillian:

1. AI generate dan present file
2. Fillian apply ke repo, test di browser
3. Fillian laporan hasil ("udah jalan bro" / "ada bug X")
4. Baru AI lanjut

Kalau Fillian bilang **"sudah aku apply dan commit"** sebelum file yang sama diedit lagi, AI
**wajib re-fetch** file itu dari raw GitHub sebelum mengeditnya.

### 4a. Pecah Perubahan Besar Menjadi Tahap Kecil

Satu sesi AI bisa terputus di tengah jalan (limit, koneksi). Karena itu **task besar tidak boleh
dikerjakan sekaligus**.

- **Task besar** = menyentuh > 5 file, lintas beberapa fitur/halaman, desain skema baru, atau
  integrasi lintas komponen (Next.js + Python + Supabase).
- Sebelum mulai, AI menulis **rencana tahap** (3–6 tahap) dan menunggu persetujuan Fillian.
  Contoh UI: (1) token & utilitas tema, (2) kerangka navigasi, (3) Beranda, (4) halaman lain, (5) docs.
- **Satu tahap = satu commit yang bisa berdiri sendiri:** maksimal ±5–8 file, build tetap lolos,
  aplikasi tetap jalan walau tahap berikutnya belum dikerjakan.
- Di akhir setiap tahap AI **berhenti** dan menyerahkan: file + tabel lokasi, hasil cek
  (type check/lint/build), commit message, dan **1 baris status tahap di `docs/TASKS.md`**
  (mis. `T-10 tahap 2/4 selesai`). Lanjut ke tahap berikutnya hanya setelah Fillian konfirmasi.
- Kalau sesi terputus, AI berikutnya melanjutkan dari status tahap di `TASKS.md`, bukan mengulang dari awal.
- Instruksi tempo "gas terus" (`TASKS.md`) berarti **tidak menunggu tanggal sprint**, bukan melewati
  titik konfirmasi per tahap.

---

## 5. Gaya Penjelasan (Wajib Dipertahankan)

AI **selalu menjelaskan apa yang dikerjakan**, bukan langsung kasih kode tanpa konteks:

- **Root cause analysis** saat debug: jelaskan KENAPA bug terjadi sebelum fix
- **Alasan keputusan teknis**: kenapa pendekatan ini vs alternatif
- **Trade-off** kalau ada beberapa opsi desain
- **Verifikasi logic** sebelum present: `node -e` untuk TypeScript/JS, `python -c` atau `pytest` untuk Python
- **Syntax/type check** sebelum present: `npx tsc --noEmit` (atau `npx esbuild`) untuk TS,
  `python -m py_compile` untuk Python

Ini bukan dianggap verbose. Ini cara kerja yang sudah terbukti efektif dan Fillian nyaman dengannya.

---

## 6. Prinsip Arsitektur (Tidak Boleh Dilanggar)

Detail dan alasannya ada di `docs/ARCHITECTURE.md` §11 Keputusan.

- **Browser tidak pernah mengakses Supabase langsung.** Semua baca/tulis lewat server Next.js
  (Server Components, Server Actions, Route Handlers) memakai secret key. RLS aktif tanpa policy publik.
- **Python hanya untuk forecast:** fungsi stateless yang menerima JSON dan mengembalikan JSON.
  Python tidak menyimpan state dan tidak memegang kredensial database.
- **Forecast dihitung saat data berubah atau tombol "Hitung ulang" ditekan**, hasilnya disimpan ke
  tabel `forecasts`. Dashboard hanya membaca hasil tersimpan, tidak pernah menunggu Python.
- **Gagal forecast tidak boleh menggagalkan penyimpanan data.**
- **Data contoh dan data nyata dipisah** lewat kolom `dataset` (`'demo'` | `'live'`). Jangan pernah dicampur.
  Aplikasi memakai SATU dataset aktif (`src/lib/dataset.ts`, env `APP_DATASET`, bawaan `demo`, D-37) untuk baca & tulis.
- **Semua tanggal bisnis bertipe `date` dalam zona Asia/Jakarta.**
- **Tailwind CSS murni (v4)**, tanpa component library. Komponen buatan sendiri di `src/components/ui/`.
- **Ringan:** hindari dependency besar, skema DB sederhana, join minimal, JSONB untuk data yang selalu dipakai utuh.

---

## 7. Model AI

Sebelum task kompleks (multi-file, desain skema baru, integrasi lintas komponen), AI **wajib
merekomendasikan model yang lebih kuat atau lebih cepat** (misalnya Opus vs Sonnet) dan menunggu
konfirmasi Fillian sebelum mulai.

---

## 8. Dokumentasi

Paket dokumen sengaja ramping. **Jangan membuat file dokumentasi baru tanpa persetujuan Fillian.**

| File | Diupdate saat |
|---|---|
| `AGENTS.md` §11 | Setiap akhir sesi, jika kondisi berubah |
| `docs/TASKS.md` | Setiap akhir sesi: status task + 1 baris di §Log |
| `docs/ARCHITECTURE.md` §11 | Ada keputusan baru atau keputusan berubah |
| `docs/PRD.md` | Fitur atau kriteria penerimaan berubah |
| `docs/STYLEGUIDE.md` | Pola UI, warna, atau komponen berubah |

- **Keputusan tidak boleh dibalik diam-diam.** Tambahkan entri baru di ARCHITECTURE §11 dan tandai
  entri lama "digantikan oleh D-xx". Jangan hapus entri lama.
- Setiap update dokumen, AI memberi ringkasan singkat apa yang berubah.

---

## 9. Aturan Kode

- **Pagination wajib** untuk query Supabase ke tabel yang bisa >1000 baris. PostgREST diam-diam
  memotong ke 1000 baris tanpa error:
  ```typescript
  const FETCH_SIZE = 1000;
  let all: Row[] = [];
  for (let from = 0; ; from += FETCH_SIZE) {
    const { data, error } = await supabase
      .from('daily_sales')
      .select('*')
      .range(from, from + FETCH_SIZE - 1);
    if (error) throw error;
    all = all.concat(data ?? []);
    if ((data ?? []).length < FETCH_SIZE) break;
  }
  ```
- **Tanggal:** pakai helper di `src/lib/date.ts` (misalnya `todayWIB()`). Jangan pakai
  `new Date().toISOString().slice(0, 10)` karena itu tanggal UTC, bisa salah hari sebelum jam 07.00 WIB.
- **Secret hanya di env server.** Jangan pernah memberi prefix `NEXT_PUBLIC_` pada key apa pun.
  Jangan commit file `.env*` selain `.env.example`.
- **Setiap aksi yang mengubah data** wajib divalidasi di server dan memanggil `isPinVerified()` (`src/lib/pin.ts`),
  walaupun halaman sudah dilindungi `src/proxy.ts`. Validasi ditulis manual (`clean*Input` di `src/lib/data/*`), tanpa zod (D-23).
- **Bentuk hasil Server Action:** `{ ok: true, message }` atau `{ ok: false, error, needPin? }`. Terjemahkan kode error
  PostgreSQL (`23505` nama dobel, `23503` masih dipakai) ke kalimat Bahasa Indonesia; jangan tampilkan pesan mentah.
- **Panggil action dari client lewat `useActionRunner`** (atau minimal `.catch(() => null)`): saat sesi PIN habis,
  proxy memotong request dan promise gagal/kosong. Hasil kosong = anggap PIN habis → tampilkan "Masukkan PIN lagi".
- **Error saat dialog terbuka tampil di dalam dialog (`DialogError`)**, bukan toast — toast tertutup lapisan modal (D-24).
- **Form dengan status "belum disimpan" wajib `useLeaveGuard`**; pindah halaman setelah konfirmasi pakai `router.push`.
- **Tulis berurutan agar tidak kehilangan data:** upsert dulu, baru hapus baris yang dibuang (contoh `saveRecipe`).
- **Halaman yang membaca DB/cookie:** `export const dynamic = "force-dynamic"` + kueri seringan mungkin (D-19).
- `src/lib/pin-token.ts` dipakai proxy, jadi **tidak boleh** mengimpor `server-only` atau Supabase.
- **Baris yang tidak ada ≠ nol.** Hari tanpa rekap = "tidak ada data", bukan penjualan 0.
- **UI Bahasa Indonesia**, angka dan tanggal format `id-ID`.
- **Tidak ada label/teks "simulasi" di UI** (D-37, prototipe). Angka dari aplikasi tidak disebut hasil nyata warung di
  proposal/presentasi.
- **Kejujuran klaim:** tampilkan error forecast apa adanya. Jangan menulis "akurat", "AI canggih",
  atau klaim sejenis di UI.
- TypeScript `strict`, hindari `any`. Tidak ada dead code atau import yang tidak terpakai.
- **Python runtime hanya `numpy`** (D-25), versi di-pin di `requirements.txt`. Paket lain wajib disetujui Fillian.
  Tes di `requirements-dev.txt` (`pytest`, `scikit-learn` sebagai pembanding). Jalankan: `py -3.12 -m pytest`.
- **Jangan membuat `src/app/api/`.** Folder `/api` di root (Python) mengambil alih rute `/api/*` di Vercel.
- **`api/forecast.py` tetap tipis:** cek `X-Forecast-Secret` (env kosong → 503), lalu panggil package `forecasting/`.
  Logika model di `forecasting/` dan wajib dites. Rumus yang ditulis sendiri wajib punya tes pembanding.

---

## 10. Komunikasi

- **Bahasa:** Indonesia casual ("bro")
- **Gaya:** langsung to the point, tapi tetap jelaskan reasoning
- Ambiguitas scope sebelum task besar → tanya dulu, jangan berasumsi
- Beberapa opsi desain → jelaskan trade-off, beri rekomendasi, tunggu konfirmasi
- **Jangan tanya lebih dari 1 pertanyaan sekaligus.** Tanya yang paling krusial dulu.

---

## 11. Kondisi Terkini

> Snapshot kondisi proyek SEKARANG. Update setiap akhir sesi. Harus tetap benar jika dibaca tanpa konteks chat.

**Terakhir diupdate:** 26 Oktober 2026 (T-21 food waste ke database, D-35, file siap)

- **Sudah data nyata (dataset `live`, Supabase region Singapura):**
  - `/rekap` — rekap harian semua menu aktif (termasuk 0), mode warung tutup, pilih tanggal s.d. 30 hari lalu.
  - `/pengaturan` — kelola menu (tambah/ubah/urutkan/nonaktifkan/hapus), bahan baku (satuan terkunci bila dipakai),
    resep per porsi, setelan `buffer_pct`. Potong per kg disimpan per bahan ayam (D-28).
  - PIN (D-21): `/pin`, cookie 30 hari, rate limit, proxy + cek di setiap action. `/status` untuk cek koneksi DB.
- **Beranda, Prediksi, Bahan** membaca forecast tersimpan dari Supabase. **Satu dataset aktif** (D-37, bawaan `demo`):
  semua halaman membaca dan menulis dataset yang sama; tidak ada pilihan mode atau label simulasi.
- **Food waste** (D-35): halaman Waste memakai dataset aktif (PIN) — catat/ubah/hapus, ringkasan & grafik 14 hari; Beranda
  menampilkan ayam terbuang & "tidak tercatat" (selisih stok − waste). Import masih template saja (T-23).
- **Python forecast:** `api/forecast.py` kontrak §6.1 (T-17, D-30, D-33): **Ridge model utama** (≥ 28 hari, alpha per
  kategori lewat backtest), ma7 hanya cadangan & pembanding, faktor yang dipelajari, rentang 10–90%; `GET` = cek kesehatan. Teruji di Vercel (12 seri ±0,9 dtk). 85 tes pytest
  (`py -3.12 -m pytest`). Contoh request: `py -3.12 scripts/forecast_demo_request.py` → `scripts/out/`.
- **Rekap per kategori + stok ayam** (D-26–D-29): 12 kategori live (diisi lewat SQL sekali pakai, di luar repo).
  Stok = belanja (kg + potong opsional, kapan saja) + sisa saat tutup → selisih; logika di `src/lib/stock.ts`.
  Omzet, harga ayam, dan stok bahan selain ayam di luar scope.
  Tabel `menus` sekarang berisi **kategori menu**. Data asli klien (menu, harga, profil) tidak boleh masuk repo.
- **Susunan halaman (D-34):** Rekap = porsi terjual saja (cadangan kasir); Bahan = rekomendasi beli + catat stok ayam
  (belanja, sisa, selisih; PIN); Prediksi = hasil per kategori + Hitung ulang.
- **Data contoh:** dataset `demo` diisi lewat `scripts/generate_demo_data.py` (T-16, seed 42, berakhir kemarin WIB;
  butuh migrasi 0005). Jalankan ulang SQL-nya lalu Hitung ulang prediksi bila datanya sudah lama.
- **Forecast tersambung (T-18, D-31):** simpan rekap → forecast `live` dihitung & disimpan (`forecast_runs`/`forecasts`);
  status + tombol Hitung ulang di halaman Prediksi. Lokal perlu `py -3.12 api\forecast.py` jalan + `FORECAST_URL` di
  `.env.local`; di Vercel `FORECAST_URL` boleh kosong.
- **Belum ada:** import penjualan kasir Ketoko (T-23, menunggu contoh export berisi data), isian penanda hari (T-22).
- **Kasir klien:** Ketoko.co.id Desktop (berlangganan). Export laporan = .xlsx tata letak cetak; per 25 Okt belum ada transaksi.
- **Database:** skema di `supabase/migrations/0001_init.sql` (10 tabel, RLS tanpa policy). Isi tabel live = data asli
  klien → **jangan pernah dimasukkan ke repo** (repo publik).
- **Deploy:** https://ayam-smart.vercel.app (auto-deploy dari `main`), region fungsi `sin1`. Cache Components dimatikan (D-16).
  Halaman pratinjau ISR 60 dtk + FreshnessGuard (D-19); halaman DB `force-dynamic`. Env di Vercel: `SUPABASE_URL`,
  `SUPABASE_SECRET_KEY`, `APP_PIN`, `SESSION_SECRET`, `FORECAST_SECRET`.
- **Lokal:** Python 3.12.10 terpasang (dipanggil `py -3.12`; `python` default = 3.15, jangan dipakai).
- **Berikutnya:** uji & push T-21 (+ jalankan ulang SQL demo) → T-22 penanda hari atau T-23 importer Ketoko (bila contoh ada) →
  T-33 data demo final (`--end` sehari sebelum demo). Sprint = batas paling lambat; boleh lebih cepat (`docs/TASKS.md`).
- **Akun:** Gmail AYAMSMART, GitHub `ayamsmartdev` (login via Google), Vercel Hobby dan Supabase Free
  (keduanya login via GitHub `ayamsmartdev`). 2FA belum diaktifkan (T-02).
- **Keputusan yang belum final:** PIN (D-06) sudah jalan tapi menunggu persetujuan klien (Q-05).
- **Masalah diketahui:** belum ada.
- **Menunggu klien:** lihat `docs/PRD.md` §8 Pertanyaan Terbuka.

---

## 12. Checklist Sebelum Present File ke Fillian

- [ ] Type/syntax check lulus (`npx tsc --noEmit` / `python -m py_compile`)
- [ ] Logic penting diverifikasi dengan simulasi (`node -e` / `python -c` / `pytest`)
- [ ] File yang diedit adalah versi terbaru (dibaca ulang jika Fillian sudah commit)
- [ ] Tidak melanggar §6 Prinsip Arsitektur dan §9 Aturan Kode
- [ ] Tabel output (File Generated / Lokasi di Repo / Status) sudah ada
- [ ] Commit message sudah disiapkan
- [ ] Tidak ada dead code / import tidak terpakai
- [ ] Dokumen yang terdampak sudah diupdate (§8)
- [ ] Untuk task besar: hanya **satu tahap** yang diserahkan, status tahap tercatat di `TASKS.md` (§4a)
