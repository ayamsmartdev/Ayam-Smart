import "server-only";
import type { ItemKind } from "@/lib/item-input";
import { selectAll } from "@/lib/data/select-all";
import { getSupabase } from "@/lib/supabase-server";

/** Item stok (tabel `ingredients`): bahan baku & perlengkapan (D-36). */
export type IngredientRow = {
  id: string;
  name: string;
  kind: ItemKind;
  /** Satuan pakai (resep, sisa, waste). */
  unit: string;
  trackStock: boolean;
  purchaseUnit: string | null;
  unitsPerPurchase: number | null;
  contentVaries: boolean;
  isActive: boolean;
  /** Dipakai di resep / waste / catatan stok → tidak bisa dihapus & satuan pakai dikunci. */
  inUse: boolean;
  /** Sudah ada catatan belanja → satuan beli dikunci (jumlah beli lama akan salah arti). */
  hasPurchases: boolean;
};

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export async function getAllIngredients(): Promise<IngredientRow[]> {
  const supabase = getSupabase();
  const [ingredients, recipes, waste, stock] = await Promise.all([
    supabase
      .from("ingredients")
      .select("id, name, kind, unit, track_stock, purchase_unit, units_per_purchase, content_varies, is_active")
      .order("name", { ascending: true }),
    supabase.from("menu_ingredients").select("ingredient_id"),
    supabase.from("food_waste").select("ingredient_id").not("ingredient_id", "is", null),
    selectAll<{ ingredient_id: string; bought_qty: number | null }>((from, to) =>
      supabase.from("daily_stock").select("ingredient_id, bought_qty").order("ingredient_id").range(from, to),
    ),
  ]);
  if (ingredients.error) throw ingredients.error;
  if (recipes.error) throw recipes.error;
  if (waste.error) throw waste.error;

  const used = new Set<string>([
    ...(recipes.data ?? []).map((r) => r.ingredient_id as string),
    ...(waste.data ?? []).map((r) => r.ingredient_id as string),
    ...stock.map((r) => r.ingredient_id),
  ]);
  const bought = new Set(stock.filter((r) => r.bought_qty !== null).map((r) => r.ingredient_id));
  return (ingredients.data ?? []).map((r) => ({
    id: r.id as string,
    name: r.name as string,
    kind: r.kind === "perlengkapan" ? "perlengkapan" : "bahan",
    unit: r.unit as string,
    trackStock: Boolean(r.track_stock),
    purchaseUnit: (r.purchase_unit as string | null) ?? null,
    unitsPerPurchase: num(r.units_per_purchase),
    contentVaries: Boolean(r.content_varies),
    isActive: Boolean(r.is_active),
    inUse: used.has(r.id as string),
    hasPurchases: bought.has(r.id as string),
  }));
}
