-- ─────────────────────────────────────────────────────────────────────────────
-- AYAMSMART — 0006_satuan_bebas.sql
-- Satuan pakai (ingredients.unit) jadi teks bebas seperti satuan beli (D-38): tiap UMKM punya satuan sendiri
-- (sachet, botol, cup, tusuk, …). Aturan: huruf kecil, tanpa spasi di ujung, 1–20 karakter.
-- Boleh desimal atau tidak ditentukan aplikasi dari nama satuan (gram/kg/ml/liter = desimal, lainnya bulat).
--
-- Jalankan SETELAH 0005_stok_umum.sql di Supabase → SQL Editor. Aman dijalankan ulang. Tidak mengubah data.
-- ─────────────────────────────────────────────────────────────────────────────
begin;

alter table public.ingredients drop constraint if exists ingredients_unit_check;
alter table public.ingredients add constraint ingredients_unit_check
  check (unit = lower(btrim(unit)) and length(unit) between 1 and 20);

commit;
