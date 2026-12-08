-- ─────────────────────────────────────────────────────────────────────────────
-- AYAMSMART — supabase/seed/stok_contoh.sql  (OPSIONAL, data contoh dataset 'demo')
-- Catatan stok contoh untuk item dipantau yang BELUM punya catatan stok 21 hari terakhir (D-42, D-43),
-- supaya kartu stok, "Menipis", dan "Tidak perlu beli" terlihat seperti warung yang sudah memakai aplikasi.
--
-- Cara kerja per item (dihitung dari rekap porsi × resep yang sudah ada):
--   • stok opname awal 21 hari lalu = ±2 hari pemakaian
--   • tiap hari: bila stok < 2 hari pemakaian → belanja sampai ±4 hari, dibulatkan ke satuan beli
--     (kg/liter per 0,5; kemasan lain per 1); stok berkurang sesuai pemakaian + food waste hari itu
--   • stok opname kedua 3 hari sebelum rekap terakhir = sama dengan perkiraan (dibulatkan)
-- Item yang sudah punya catatan stok (mis. ayam) TIDAK disentuh. Aman dijalankan ulang (yang sudah ada dilewati).
-- Jalankan SETELAH migrasi 0007_pantau_semua.sql di Supabase → SQL Editor.
-- ─────────────────────────────────────────────────────────────────────────────
do $$
declare
  ds        constant text := 'demo';
  last_d    date;
  start_d   date;
  d         date;
  it        record;
  upp       numeric;
  step      numeric;
  whole     boolean;
  avg_use   numeric;
  used      numeric;
  stock     numeric;
  buy       numeric;
  cnt       numeric;
begin
  select max(sale_date) into last_d from public.daily_sales where dataset = ds;
  if last_d is null then
    raise notice 'Belum ada rekap penjualan dataset %, tidak ada yang dibuat.', ds;
    return;
  end if;
  start_d := last_d - 20;

  for it in
    select i.id, i.name, i.unit, i.purchase_unit, i.units_per_purchase
      from public.ingredients i
     where i.is_active and i.track_stock
       and exists (select 1 from public.menu_ingredients mi where mi.ingredient_id = i.id)
       and not exists (select 1 from public.daily_stock s
                        where s.dataset = ds and s.ingredient_id = i.id and s.stock_date >= start_d)
  loop
    upp   := coalesce(it.units_per_purchase, 1);
    step  := case when it.purchase_unit in ('kg', 'liter', 'l') then 0.5 else 1 end;
    whole := it.unit not in ('gram', 'gr', 'g', 'kg', 'ons', 'ml', 'liter', 'l', 'cc');

    -- Rata-rata pemakaian per hari buka (porsi × resep).
    select coalesce(avg(u), 0) into avg_use from (
      select sum(s.qty * mi.qty_per_portion) as u
        from public.daily_sales s
        join public.menu_ingredients mi on mi.menu_id = s.menu_id and mi.ingredient_id = it.id
       where s.dataset = ds and s.sale_date between start_d and last_d
       group by s.sale_date) x;
    continue when avg_use <= 0;

    -- Stok opname awal.
    stock := case when whole then round(avg_use * 2) else round(avg_use * 2, 0) end;
    insert into public.daily_stock (dataset, stock_date, ingredient_id, leftover)
    values (ds, start_d, it.id, stock)
    on conflict (dataset, stock_date, ingredient_id) do nothing;

    d := start_d + 1;
    while d <= last_d loop
      if not exists (select 1 from public.daily_context c where c.dataset = ds and c.ctx_date = d and c.tag = 'tutup') then
        select coalesce(sum(s.qty * mi.qty_per_portion), 0) into used
          from public.daily_sales s
          join public.menu_ingredients mi on mi.menu_id = s.menu_id and mi.ingredient_id = it.id
         where s.dataset = ds and s.sale_date = d;
        -- Food waste tercatat ikut mengurangi stok (sama dengan buku stok aplikasi).
        used := used + coalesce((
          select sum(case when w.ingredient_id = it.id then w.qty else w.qty * coalesce(mi.qty_per_portion, 0) end)
            from public.food_waste w
            left join public.menu_ingredients mi on mi.menu_id = w.menu_id and mi.ingredient_id = it.id
           where w.dataset = ds and w.waste_date = d and (w.ingredient_id = it.id or mi.menu_id is not null)), 0);

        buy := null;
        if stock < avg_use * 2 then
          buy := ceil(((avg_use * 4 - stock) / upp) / step) * step;
          if buy <= 0 then buy := null; end if;
        end if;
        if buy is not null then stock := stock + buy * upp; end if;
        stock := greatest(0, stock - used);

        if buy is not null or d = last_d - 3 then
          cnt := case when d = last_d - 3 then (case when whole then round(stock) else round(stock, 0) end) end;
          if cnt is not null then stock := cnt; end if;
          insert into public.daily_stock (dataset, stock_date, ingredient_id, bought_qty, leftover)
          values (ds, d, it.id, buy, cnt)
          on conflict (dataset, stock_date, ingredient_id) do nothing;
        end if;
      end if;
      d := d + 1;
    end loop;
    raise notice '% : stok contoh dibuat (pemakaian ±% %/hari)', it.name, round(avg_use, 1), it.unit;
  end loop;
end $$;

-- Cek: jumlah catatan stok contoh per item.
select i.name, count(*) as catatan, count(s.bought_qty) as belanja, count(s.leftover) as stok_opname
  from public.daily_stock s
  join public.ingredients i on i.id = s.ingredient_id
 where s.dataset = 'demo' and s.stock_date >= (select max(sale_date) - 20 from public.daily_sales where dataset = 'demo')
 group by i.name
 order by i.name;
