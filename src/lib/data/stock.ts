import "server-only";
import { addDays } from "@/lib/date";
import { DATASET } from "@/lib/dataset";
import { LEDGER_DAYS } from "@/lib/dashboard";
import { selectAll } from "@/lib/data/select-all";
import { getWasteFacts } from "@/lib/data/waste";
import {
  averageDailyUsage,
  type Conversion,
  CONVERSION_WINDOW_DAYS,
  conversionFor,
  entryFromRow,
  itemLedger,
  type StockEntry,
  type StockItem,
  stockDays,
  STOCK_ROW_COLUMNS,
  type StockRow,
  usedByRecap,
  wasteUnitsByDate,
} from "@/lib/inventory";
import { isWholeUnit } from "@/lib/units";
import { getSupabase } from "@/lib/supabase-server";

/** Item dipantau untuk kartu stok di halaman Bahan (T-43 2b-2). */
export type StockItemView = StockItem & {
  /** Kolom lama ayam (masa transisi D-36): kolom stok lama ikut diisi untuk item ini. */
  isChicken: boolean;
  /** Takaran per porsi tiap kategori (dari resep); kosong = item tidak di resep. */
  perPortion: Record<string, number>;
  /** Isi per satuan beli untuk perkiraan (rata-rata 14 hari bila isinya tidak tetap, selain itu pengaturan). */
  conversion: Conversion;
};

/** Buku stok satu item untuk kartu di halaman Bahan (D-42). */
export type StockBookItem = {
  /** Stok saat buka tanggal itu (= tutup hari sebelumnya, dari buku stok). */
  opening: number;
  /** True jika `opening` perkiraan (hari sebelumnya tidak di-stok opname). */
  openingEstimated: boolean;
  /** Stok opname terakhir sebelum tanggal itu; null jika belum pernah dihitung (dianggap mulai dari 0). */
  lastCounted: string | null;
  /** Terpakai tanggal itu menurut rekap × resep (atau rata-rata pemakaian); null jika belum diketahui. */
  used: number | null;
  /** Food waste item ini yang tercatat pada tanggal itu. */
  wasted: number;
};

export type StockBook = {
  /** Catatan stok tanggal itu (belanja / hasil stok opname). */
  entries: Record<string, StockEntry>;
  items: Record<string, StockBookItem>;
  qtyByMenu: Record<string, number>;
  closed: boolean;
  /** Waktu terakhir stok tanggal ini disimpan (ISO) atau null. */
  savedAt: string | null;
};

type ItemRow = {
  id: string;
  name: string;
  unit: string;
  kind: string;
  purchase_unit: string | null;
  units_per_purchase: number | string | null;
  content_varies: boolean;
  is_chicken: boolean;
};

/** Item aktif yang dipantau + resep + isi per satuan beli s.d. `date`. */
export async function getStockItems(date: string): Promise<StockItemView[]> {
  const supabase = getSupabase();
  // Tiga query sekaligus; resep & belanja item lain disaring di bawah (datanya kecil).
  const [items, recipes, purchases] = await Promise.all([
    supabase
      .from("ingredients")
      .select("id, name, unit, kind, purchase_unit, units_per_purchase, content_varies, is_chicken")
      .eq("track_stock", true)
      .eq("is_active", true)
      .order("kind", { ascending: true })
      .order("name", { ascending: true }),
    supabase.from("menu_ingredients").select("menu_id, ingredient_id, qty_per_portion").limit(5000),
    supabase
      .from("daily_stock")
      .select(`ingredient_id, ${STOCK_ROW_COLUMNS}`)
      .eq("dataset", DATASET)
      .gte("stock_date", addDays(date, -(CONVERSION_WINDOW_DAYS - 1)))
      .lte("stock_date", date)
      .limit(5000),
  ]);
  if (items.error) throw items.error;
  if (recipes.error) throw recipes.error;
  if (purchases.error) throw purchases.error;

  return ((items.data ?? []) as ItemRow[]).map((r) => {
    const item: StockItem = {
      id: r.id,
      name: r.name,
      unit: r.unit,
      kind: r.kind === "perlengkapan" ? "perlengkapan" : "bahan",
      purchaseUnit: r.purchase_unit ?? null,
      unitsPerPurchase: r.units_per_purchase === null ? null : Number(r.units_per_purchase),
      contentVaries: Boolean(r.content_varies),
      trackStock: true,
    };
    const recent = ((purchases.data ?? []) as (StockRow & { ingredient_id: string })[])
      .filter((p) => p.ingredient_id === r.id)
      .map(entryFromRow);
    return {
      ...item,
      isChicken: Boolean(r.is_chicken),
      perPortion: Object.fromEntries(
        (recipes.data ?? [])
          .filter((x) => x.ingredient_id === r.id)
          .map((x) => [x.menu_id as string, Number(x.qty_per_portion)]),
      ),
      conversion: conversionFor(item, recent),
    };
  });
}

/** Buku stok 60 hari s.d. tanggal itu untuk item dipantau: stok saat buka, pemakaian, waste (D-42). */
export async function getStockBook(
  date: string,
  itemsSource: StockItemView[] | Promise<StockItemView[]>,
): Promise<StockBook> {
  const supabase = getSupabase();
  const from = addDays(date, -(LEDGER_DAYS - 1));
  const [rows, sales, closedDays, waste] = await Promise.all([
    selectAll<StockRow & { ingredient_id: string; stock_date: string; updated_at: string }>((f, t) =>
      supabase
        .from("daily_stock")
        .select(`ingredient_id, stock_date, updated_at, ${STOCK_ROW_COLUMNS}`)
        .eq("dataset", DATASET)
        .gte("stock_date", from)
        .lte("stock_date", date)
        .order("stock_date")
        .order("ingredient_id")
        .range(f, t),
    ),
    selectAll<{ sale_date: string; menu_id: string; qty: number }>((f, t) =>
      supabase
        .from("daily_sales")
        .select("sale_date, menu_id, qty")
        .eq("dataset", DATASET)
        .gte("sale_date", from)
        .lte("sale_date", date)
        .order("sale_date")
        .order("menu_id")
        .range(f, t),
    ),
    supabase
      .from("daily_context")
      .select("ctx_date")
      .eq("dataset", DATASET)
      .eq("tag", "tutup")
      .gte("ctx_date", from)
      .lte("ctx_date", date),
    getWasteFacts(DATASET, from, date),
  ]);
  if (closedDays.error) throw closedDays.error;
  // Daftar item boleh dibaca bersamaan dengan query di atas (diteruskan sebagai promise).
  const items = await itemsSource;

  const closed = new Set((closedDays.data ?? []).map((r) => r.ctx_date as string));
  const salesByDate = new Map<string, Record<string, number>>();
  for (const r of sales) {
    if (closed.has(r.sale_date)) continue;
    (salesByDate.get(r.sale_date) ?? salesByDate.set(r.sale_date, {}).get(r.sale_date)!)[r.menu_id] = Number(r.qty);
  }
  const entriesBy = new Map<string, Map<string, StockEntry>>();
  for (const r of rows) {
    (entriesBy.get(r.ingredient_id) ?? entriesBy.set(r.ingredient_id, new Map()).get(r.ingredient_id)!).set(
      r.stock_date,
      entryFromRow(r),
    );
  }
  const yesterday = addDays(date, -1);
  const days14 = Array.from({ length: CONVERSION_WINDOW_DAYS }, (_, i) => addDays(yesterday, i - CONVERSION_WINDOW_DAYS + 1));

  const bookItems: Record<string, StockBookItem> = {};
  for (const item of items) {
    const entries = entriesBy.get(item.id) ?? new Map<string, StockEntry>();
    const hasRecipe = Object.keys(item.perPortion).length > 0;
    const whole = isWholeUnit(item.unit);
    const recapOn = (d: string) => {
      if (!hasRecipe || closed.has(d)) return null;
      const s = salesByDate.get(d);
      return s ? usedByRecap(s, item.perPortion) : null;
    };
    const usage = hasRecipe
      ? null
      : averageDailyUsage(
          stockDays({
            dates: days14,
            entries,
            closed,
            conversion: item.conversion.value,
            contentVaries: item.contentVaries,
            whole,
            usedByRecapOn: recapOn,
          }),
        );
    const ledger = itemLedger({
      item,
      perPortion: item.perPortion,
      entries,
      salesByDate,
      closed,
      waste,
      conversion: item.conversion.value,
      from,
      end: yesterday,
      usagePerDay: usage,
    });
    bookItems[item.id] = {
      opening: ledger.closing,
      openingEstimated: ledger.estimated,
      lastCounted: ledger.lastCounted,
      used: closed.has(date) ? 0 : hasRecipe ? recapOn(date) : usage,
      wasted: wasteUnitsByDate(waste, item.id, item.perPortion).get(date) ?? 0,
    };
  }

  const today = rows.filter((r) => r.stock_date === date);
  return {
    entries: Object.fromEntries(today.map((r) => [r.ingredient_id, entryFromRow(r)])),
    items: bookItems,
    qtyByMenu: closed.has(date) ? {} : (salesByDate.get(date) ?? {}),
    closed: closed.has(date),
    savedAt: today.map((r) => r.updated_at).sort().at(-1) ?? null,
  };
}
