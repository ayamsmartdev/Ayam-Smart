-- ─────────────────────────────────────────────────────────────────────────────
-- AYAMSMART — resep_contoh.sql (data contoh, D-37)
-- Bahan & perlengkapan + resep per porsi untuk 12 kategori menu, supaya rekomendasi belanja semua bahan terlihat.
-- Takaran = asumsi wajar warung ayam geprek; ubah lewat Menu & resep kapan saja.
-- Ayam dada sama dengan scripts/generate_demo_data.py (1 potong/porsi, steak double 2) → stok ayam tidak berubah.
--
-- Yang dilakukan:
--   1. Menambah item yang belum ada (nama sama → dilewati, tidak diubah).
--   2. MENGGANTI resep 12 kategori di bawah dengan resep contoh ini (resep kategori lain tidak disentuh).
-- Dibatalkan seluruhnya bila kategori/“Ayam dada” tidak ada, atau ada item bernama sama dengan satuan berbeda.
-- Jalankan setelah 0006_satuan_bebas.sql di Supabase → SQL Editor. Aman dijalankan ulang.
-- ─────────────────────────────────────────────────────────────────────────────
begin;

create temporary table contoh_item (name text, unit text, kind text, track_stock boolean,
  purchase_unit text, units_per_purchase numeric, content_varies boolean) on commit drop;
insert into contoh_item values
  ('Tepung bumbu',       'gram',   'bahan',        true,  'pack',  1000, false),
  ('Minyak goreng',      'ml',     'bahan',        true,  'liter', 1000, false),
  ('Beras',              'gram',   'bahan',        false, 'kg',    1000, false),
  ('Cabai rawit',        'gram',   'bahan',        false, 'kg',    1000, false),
  ('Bawang putih',       'gram',   'bahan',        false, 'kg',    1000, false),
  ('Kecap manis',        'ml',     'bahan',        false, 'botol',  600, false),
  ('Keju',               'gram',   'bahan',        false, 'pack',   250, false),
  ('Mayones',            'gram',   'bahan',        false, 'pack',  1000, false),
  ('Saos sambal',        'sachet', 'bahan',        true,  'pack',    15, false),
  ('Kentang beku',       'gram',   'bahan',        false, 'pack',  1000, false),
  ('Nugget ayam',        'pcs',    'bahan',        false, 'pack',    20, false),
  ('Bakso',              'pcs',    'bahan',        false, 'pack',    50, false),
  ('Sosis',              'pcs',    'bahan',        false, 'pack',    20, false),
  ('Ikan lele',          'ekor',   'bahan',        false, 'kg',       5, true),
  ('Kulit ayam',         'gram',   'bahan',        false, 'kg',    1000, false),
  ('Styrofoam',          'pcs',    'perlengkapan', true,  'pak',     50, false),
  ('Cup kertas',         'pcs',    'perlengkapan', false, 'pak',     50, false),
  ('Sendok plastik',     'pcs',    'perlengkapan', false, 'pak',    100, false);

create temporary table contoh_resep (menu text, item text, qty numeric) on commit drop;
insert into contoh_resep values
  -- Menu ayam + nasi
  ('Geprek bakar', 'Ayam dada', 1), ('Geprek bakar', 'Kecap manis', 15), ('Geprek bakar', 'Minyak goreng', 10),
  ('Geprek bakar', 'Beras', 100), ('Geprek bakar', 'Cabai rawit', 15), ('Geprek bakar', 'Bawang putih', 5),
  ('Geprek bakar', 'Styrofoam', 0.6), ('Geprek bakar', 'Sendok plastik', 0.6),

  ('Geprek', 'Ayam dada', 1), ('Geprek', 'Tepung bumbu', 40), ('Geprek', 'Minyak goreng', 40),
  ('Geprek', 'Beras', 100), ('Geprek', 'Cabai rawit', 15), ('Geprek', 'Bawang putih', 5),
  ('Geprek', 'Styrofoam', 0.6), ('Geprek', 'Sendok plastik', 0.6),

  ('Spesial', 'Ayam dada', 1), ('Spesial', 'Tepung bumbu', 40), ('Spesial', 'Minyak goreng', 40),
  ('Spesial', 'Beras', 100), ('Spesial', 'Cabai rawit', 20), ('Spesial', 'Bawang putih', 5),
  ('Spesial', 'Keju', 15), ('Spesial', 'Mayones', 10), ('Spesial', 'Styrofoam', 0.6), ('Spesial', 'Sendok plastik', 0.6),

  ('Crispy steak single', 'Ayam dada', 1), ('Crispy steak single', 'Tepung bumbu', 60), ('Crispy steak single', 'Minyak goreng', 50),
  ('Crispy steak single', 'Beras', 100), ('Crispy steak single', 'Mayones', 15), ('Crispy steak single', 'Saos sambal', 1),
  ('Crispy steak single', 'Styrofoam', 0.6), ('Crispy steak single', 'Sendok plastik', 0.6),

  ('Crispy steak double', 'Ayam dada', 2), ('Crispy steak double', 'Tepung bumbu', 120), ('Crispy steak double', 'Minyak goreng', 90),
  ('Crispy steak double', 'Beras', 100), ('Crispy steak double', 'Mayones', 20), ('Crispy steak double', 'Saos sambal', 1),
  ('Crispy steak double', 'Styrofoam', 0.6), ('Crispy steak double', 'Sendok plastik', 0.6),

  ('Ayam katsu', 'Ayam dada', 1), ('Ayam katsu', 'Tepung bumbu', 40), ('Ayam katsu', 'Minyak goreng', 40),
  ('Ayam katsu', 'Beras', 100), ('Ayam katsu', 'Mayones', 15), ('Ayam katsu', 'Saos sambal', 1),
  ('Ayam katsu', 'Styrofoam', 0.6), ('Ayam katsu', 'Sendok plastik', 0.6),

  ('Ayam crispy', 'Ayam dada', 1), ('Ayam crispy', 'Tepung bumbu', 50), ('Ayam crispy', 'Minyak goreng', 45),
  ('Ayam crispy', 'Beras', 100), ('Ayam crispy', 'Cabai rawit', 5), ('Ayam crispy', 'Saos sambal', 1),
  ('Ayam crispy', 'Styrofoam', 0.6), ('Ayam crispy', 'Sendok plastik', 0.6),

  ('Lele', 'Ikan lele', 1), ('Lele', 'Tepung bumbu', 20), ('Lele', 'Minyak goreng', 50), ('Lele', 'Beras', 100),
  ('Lele', 'Cabai rawit', 10), ('Lele', 'Bawang putih', 5), ('Lele', 'Styrofoam', 0.6), ('Lele', 'Sendok plastik', 0.6),

  -- Camilan
  ('Kulit crispy', 'Kulit ayam', 100), ('Kulit crispy', 'Tepung bumbu', 30), ('Kulit crispy', 'Minyak goreng', 40),
  ('Kulit crispy', 'Saos sambal', 1), ('Kulit crispy', 'Cup kertas', 0.6),

  ('Nugget', 'Nugget ayam', 5), ('Nugget', 'Minyak goreng', 30), ('Nugget', 'Saos sambal', 1), ('Nugget', 'Cup kertas', 0.6),

  ('Bakso & sosis', 'Bakso', 3), ('Bakso & sosis', 'Sosis', 2), ('Bakso & sosis', 'Minyak goreng', 20),
  ('Bakso & sosis', 'Saos sambal', 1), ('Bakso & sosis', 'Cup kertas', 0.6),

  ('Kentang', 'Kentang beku', 150), ('Kentang', 'Minyak goreng', 30), ('Kentang', 'Saos sambal', 1), ('Kentang', 'Cup kertas', 0.6);

-- Pemeriksaan sebelum mengubah apa pun.
do $$
declare
  missing text;
begin
  select string_agg(distinct r.menu, ', ') into missing
    from contoh_resep r
   where not exists (select 1 from public.menus m where lower(trim(m.name)) = lower(r.menu));
  if missing is not null then
    raise exception 'Kategori menu belum ada: %', missing;
  end if;
  if not exists (select 1 from public.ingredients where lower(trim(name)) = 'ayam dada') then
    raise exception 'Bahan "Ayam dada" tidak ada.';
  end if;
  select string_agg(format('%s (sekarang %s, resep contoh %s)', i.name, i.unit, c.unit), '; ') into missing
    from contoh_item c
    join public.ingredients i on lower(trim(i.name)) = lower(c.name)
   where i.unit <> c.unit;
  if missing is not null then
    raise exception 'Item sudah ada dengan satuan berbeda: %. Ganti nama/satuan di Menu & resep dulu.', missing;
  end if;
end $$;

-- 1. Item baru (yang sudah ada tidak diubah).
insert into public.ingredients (name, unit, kind, track_stock, purchase_unit, units_per_purchase, content_varies)
select c.name, c.unit, c.kind, c.track_stock, c.purchase_unit, c.units_per_purchase, c.content_varies
  from contoh_item c
 where not exists (select 1 from public.ingredients i where lower(trim(i.name)) = lower(c.name));

-- 2. Resep 12 kategori diganti resep contoh.
delete from public.menu_ingredients mi
 using public.menus m
 where mi.menu_id = m.id
   and lower(trim(m.name)) in (select distinct lower(menu) from contoh_resep);

insert into public.menu_ingredients (menu_id, ingredient_id, qty_per_portion)
select m.id, i.id, r.qty
  from contoh_resep r
  join public.menus m on lower(trim(m.name)) = lower(r.menu)
  join public.ingredients i on lower(trim(i.name)) = lower(r.item);

commit;

-- Cek: jumlah bahan per kategori.
select m.name as kategori, count(*) as bahan, string_agg(i.name || ' ' || mi.qty_per_portion || ' ' || i.unit, ', ' order by i.name) as resep
  from public.menu_ingredients mi
  join public.menus m on m.id = mi.menu_id
  join public.ingredients i on i.id = mi.ingredient_id
 group by m.name
 order by m.name;
