-- ─────────────────────────────────────────────────────────────────────────────
-- AYAMSMART — 0005_stok_umum.sql
-- Stok untuk SEMUA jenis item, bukan hanya ayam (D-36): bahan baku dan perlengkapan
-- (styrofoam, kantong, sendok, cup, …), dengan satuan stok + satuan beli + isi per satuan beli.
--
--   ingredients.track_stock         = item dipantau (punya kartu stok: belanja & sisa)
--   ingredients.kind                = 'bahan' | 'perlengkapan'
--   ingredients.purchase_unit       = satuan beli (kg, pak, dus, ikat, …); null = dibeli dalam satuan stok
--   ingredients.units_per_purchase  = isi satuan stok per 1 satuan beli (ayam 9 potong/kg, styrofoam 50 pcs/pak)
--   ingredients.content_varies      = isi per satuan beli tidak tetap → jumlah asli boleh dicatat saat belanja
--                                     dan rekomendasi memakai rata-rata 14 hari (perilaku ayam, D-29)
--   daily_stock.bought_qty          = jumlah dibeli dalam satuan beli (atau satuan stok jika tanpa satuan beli)
--   daily_stock.bought_units        = isi asli yang didapat dalam satuan stok (opsional)
--   daily_stock.leftover            = sisa saat tutup dalam satuan stok
--
-- Tahap "expand": kolom lama (is_chicken, pieces_per_kg, bought_kg, bought_pieces, leftover_pieces)
-- SENGAJA BELUM DIHAPUS supaya versi aplikasi yang sedang jalan di production tetap normal selama
-- kode baru dites lokal (lokal & production memakai database yang sama). Kolom lama dihapus di 0006
-- setelah semua halaman pindah ke kolom baru.
--
-- Jalankan SETELAH 0004_belanja_sisa.sql di Supabase → SQL Editor. Aman dijalankan ulang.
-- Tidak menghapus data apa pun.
-- ─────────────────────────────────────────────────────────────────────────────
begin;

-- 1. Satuan stok diperluas (urutan sama dengan src/lib/units.ts). Nilai lama tetap berlaku.
alter table public.ingredients drop constraint if exists ingredients_unit_check;
alter table public.ingredients add constraint ingredients_unit_check
  check (unit in ('potong', 'pcs', 'buah', 'butir', 'lembar', 'bungkus', 'porsi', 'gelas',
                  'gram', 'kg', 'ml', 'liter'));

-- 2. Pengaturan stok per item.
alter table public.ingredients
  add column if not exists kind               text not null default 'bahan',
  add column if not exists track_stock        boolean not null default false,
  add column if not exists purchase_unit      text,
  add column if not exists units_per_purchase numeric(10, 2),
  add column if not exists content_varies     boolean not null default false;

alter table public.ingredients drop constraint if exists ingredients_kind_check;
alter table public.ingredients add constraint ingredients_kind_check
  check (kind in ('bahan', 'perlengkapan'));

-- Satuan beli teks bebas (tiap UMKM beda: pak, dus, ikat, renteng, …), huruf kecil, 1–20 karakter,
-- dan tidak sama dengan satuan stok (kalau sama, cukup dikosongkan).
alter table public.ingredients drop constraint if exists ingredients_purchase_unit_check;
alter table public.ingredients add constraint ingredients_purchase_unit_check
  check (purchase_unit is null
         or (purchase_unit = lower(btrim(purchase_unit))
             and length(purchase_unit) between 1 and 20
             and purchase_unit <> unit));

alter table public.ingredients drop constraint if exists ingredients_units_per_purchase_check;
alter table public.ingredients add constraint ingredients_units_per_purchase_check
  check (units_per_purchase is null or (units_per_purchase > 0 and units_per_purchase <= 100000));

-- Satuan beli dan isinya selalu berpasangan.
alter table public.ingredients drop constraint if exists ingredients_purchase_pair_check;
alter table public.ingredients add constraint ingredients_purchase_pair_check
  check ((purchase_unit is null) = (units_per_purchase is null));

alter table public.ingredients drop constraint if exists ingredients_content_varies_check;
alter table public.ingredients add constraint ingredients_content_varies_check
  check (not content_varies or purchase_unit is not null);

-- Aturan lama "ayam wajib satuan potong + potong/kg" (0003) diganti aturan umum di atas.
alter table public.ingredients drop constraint if exists ingredients_per_kg_check;

-- Bahan ayam lama → item dipantau, dibeli per kg, isi per kg tidak tetap.
update public.ingredients
   set track_stock        = true,
       kind               = 'bahan',
       purchase_unit      = 'kg',
       units_per_purchase = pieces_per_kg,
       content_varies     = true
 where is_chicken
   and pieces_per_kg is not null
   and purchase_unit is null;

-- 3. Stok harian dalam satuan umum. Batas 100.000 berlaku untuk semua satuan (gram/ml bisa besar).
alter table public.daily_stock
  add column if not exists bought_qty   numeric(10, 2),
  add column if not exists bought_units numeric(10, 2),
  add column if not exists leftover     numeric(10, 2);

alter table public.daily_stock drop constraint if exists daily_stock_bought_qty_check;
alter table public.daily_stock add constraint daily_stock_bought_qty_check
  check (bought_qty is null or (bought_qty >= 0 and bought_qty <= 100000));

alter table public.daily_stock drop constraint if exists daily_stock_bought_units_check;
alter table public.daily_stock add constraint daily_stock_bought_units_check
  check (bought_units is null or (bought_units >= 0 and bought_units <= 100000));

alter table public.daily_stock drop constraint if exists daily_stock_leftover_check;
alter table public.daily_stock add constraint daily_stock_leftover_check
  check (leftover is null or (leftover >= 0 and leftover <= 100000));

-- Salin stok ayam lama ke kolom baru (baris yang belum tersalin saja → aman dijalankan ulang).
update public.daily_stock
   set bought_qty   = bought_kg,
       bought_units = bought_pieces,
       leftover     = leftover_pieces
 where bought_qty is null and bought_units is null and leftover is null;

-- Masa transisi: baris boleh berisi kolom lama (aplikasi lama) ATAU kolom baru (aplikasi baru).
-- 0006 memperketat aturan ini ke kolom baru saja.
alter table public.daily_stock drop constraint if exists daily_stock_not_empty;
alter table public.daily_stock add constraint daily_stock_not_empty
  check (num_nonnulls(bought_qty, bought_units, leftover, bought_kg, bought_pieces, leftover_pieces) >= 1);

commit;
