-- ─────────────────────────────────────────────────────────────────────────────
-- AYAMSMART — 0008_perkiraan_awal.sql
-- Perkiraan porsi per hari dari pemilik untuk pengguna baru tanpa riwayat penjualan (D-44).
--   menus.initial_daily = perkiraan porsi/hari kategori itu; null = tidak diisi.
-- Dipakai forecast selama data < 7 hari: 0 hari = perkiraan pemilik, 1–6 hari = dicampur rata-rata data nyata.
--
-- Jalankan SETELAH 0007_pantau_semua.sql di Supabase → SQL Editor. Aman dijalankan ulang. Tidak mengubah data.
-- ─────────────────────────────────────────────────────────────────────────────
begin;

alter table public.menus add column if not exists initial_daily integer;

alter table public.menus drop constraint if exists menus_initial_daily_check;
alter table public.menus add constraint menus_initial_daily_check
  check (initial_daily is null or (initial_daily >= 0 and initial_daily <= 9999));

commit;
