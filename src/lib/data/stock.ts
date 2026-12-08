import "server-only";
import { addDays } from "@/lib/date";
import { DATASET } from "@/lib/dataset";
import {
  type Conversion,
  CONVERSION_WINDOW_DAYS,
  conversionFor,
  entryFromRow,
  findPreviousLeftover,
  LEFTOVER_LOOKBACK_DAYS,
  type StockEntry,
  type StockItem,
  STOCK_ROW_COLUMNS,
  type StockRow,
} from "@/lib/inventory";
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

/** Stok tercatat pada satu tanggal + sisa terakhir sebelumnya per item. */
export type StockDayData = {
  entries: Record<string, StockEntry>;
  /** Sisa terakhir sebelum tanggal ini (hari tutup dilewati); null = tidak diketahui. */
  previousLeftover: Record<string, number | null>;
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

/** Stok satu tanggal + sisa terakhir sebelumnya (melewati hari tutup). */
export async function getStockDay(date: string): Promise<StockDayData> {
  const supabase = getSupabase();
  const from = addDays(date, -LEFTOVER_LOOKBACK_DAYS);
  const [rows, closedDays] = await Promise.all([
    supabase
      .from("daily_stock")
      .select(`ingredient_id, stock_date, updated_at, ${STOCK_ROW_COLUMNS}`)
      .eq("dataset", DATASET)
      .gte("stock_date", from)
      .lte("stock_date", date)
      .limit(5000),
    supabase
      .from("daily_context")
      .select("ctx_date")
      .eq("dataset", DATASET)
      .eq("tag", "tutup")
      .gte("ctx_date", from)
      .lte("ctx_date", addDays(date, -1)),
  ]);
  if (rows.error) throw rows.error;
  if (closedDays.error) throw closedDays.error;

  type Row = StockRow & { ingredient_id: string; stock_date: string; updated_at: string };
  const all = (rows.data ?? []) as Row[];
  const today = all.filter((r) => r.stock_date === date);
  const leftoverBy: Record<string, Record<string, number | null>> = {};
  for (const r of all) {
    if (r.stock_date >= date) continue;
    (leftoverBy[r.ingredient_id] ??= {})[r.stock_date] = entryFromRow(r).leftover;
  }
  const previousDates = Array.from({ length: LEFTOVER_LOOKBACK_DAYS }, (_, i) => addDays(date, -(i + 1)));
  const closed = new Set((closedDays.data ?? []).map((r) => r.ctx_date as string));
  const ids = new Set([...Object.keys(leftoverBy), ...today.map((r) => r.ingredient_id)]);

  return {
    entries: Object.fromEntries(today.map((r) => [r.ingredient_id, entryFromRow(r)])),
    previousLeftover: Object.fromEntries(
      [...ids].map((id) => [id, findPreviousLeftover(previousDates, leftoverBy[id] ?? {}, closed)]),
    ),
    savedAt: today.map((r) => r.updated_at).sort().at(-1) ?? null,
  };
}
