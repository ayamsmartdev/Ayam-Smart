-- ─────────────────────────────────────────────────────────────────────────────
-- AYAMSMART — 0007_pantau_semua.sql
-- Semua item dipantau secara bawaan (D-43). Sejak stok otomatis (D-42) item dipantau tidak menambah beban:
-- cukup isi belanja, stok berkurang sendiri dari rekap × resep. Item yang tidak dipantau dianggap stoknya 0,
-- sehingga rekomendasi menyuruh beli penuh setiap hari (mis. kecap 1 botol yang cukup beberapa hari).
-- Pilihan "Pantau stok" tetap ada di Menu & resep untuk pengecualian.
--
-- Jalankan SETELAH 0006_satuan_bebas.sql di Supabase → SQL Editor. Aman dijalankan ulang.
-- Tidak menghapus data; hanya mengubah tanda dipantau.
-- ─────────────────────────────────────────────────────────────────────────────
begin;

alter table public.ingredients alter column track_stock set default true;

update public.ingredients set track_stock = true where not track_stock;

commit;

-- Cek: semua item seharusnya dipantau.
select track_stock, count(*) from public.ingredients group by track_stock;
