"use server";

import { revalidatePath } from "next/cache";
import { cleanItemInput, itemColumns } from "@/lib/item-input";
import { isPinVerified } from "@/lib/pin";
import { getSupabase } from "@/lib/supabase-server";
import type { MenuActionResult as ActionResult } from "./menus";

const NEED_PIN: ActionResult = { ok: false, needPin: true, error: "Sesi PIN habis. Masukkan PIN lagi lalu ulangi." };
const DB_DOWN: ActionResult = { ok: false, error: "Database tidak terjangkau. Coba lagi sebentar." };

function pgCode(error: unknown): string | undefined {
  return typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : undefined;
}

function done(message: string): ActionResult {
  for (const path of ["/pengaturan", "/waste", "/bahan", "/"]) revalidatePath(path);
  return { ok: true, message };
}

export async function createIngredient(input: unknown): Promise<ActionResult> {
  if (!(await isPinVerified())) return NEED_PIN;
  const parsed = cleanItemInput(input);
  if (!parsed.ok) return parsed;
  const { name } = parsed.value;

  const { error } = await getSupabase().from("ingredients").insert(itemColumns(parsed.value));
  if (pgCode(error) === "23505") return { ok: false, error: `Item "${name}" sudah ada.` };
  if (error) return DB_DOWN;
  return done(`Item "${name}" ditambahkan.`);
}

export async function updateIngredient(id: unknown, input: unknown): Promise<ActionResult> {
  if (!(await isPinVerified())) return NEED_PIN;
  if (typeof id !== "string" || id.length === 0) return { ok: false, error: "Item tidak dikenal." };
  const parsed = cleanItemInput(input);
  if (!parsed.ok) return parsed;
  const { name, unit, purchaseUnit } = parsed.value;
  const supabase = getSupabase();

  const current = await supabase.from("ingredients").select("unit, purchase_unit").eq("id", id).maybeSingle();
  if (current.error) return DB_DOWN;
  if (!current.data) return { ok: false, error: "Item tidak ditemukan. Muat ulang halaman." };

  // Satuan pakai dikunci jika sudah dipakai: takaran/sisa lama (mis. 25 gram) salah arti setelah jadi kg.
  if (current.data.unit !== unit) {
    const [rec, waste, stock] = await Promise.all([
      supabase.from("menu_ingredients").select("menu_id", { count: "exact", head: true }).eq("ingredient_id", id),
      supabase.from("food_waste").select("id", { count: "exact", head: true }).eq("ingredient_id", id),
      supabase.from("daily_stock").select("ingredient_id", { count: "exact", head: true }).eq("ingredient_id", id),
    ]);
    if (rec.error || waste.error || stock.error) return DB_DOWN;
    if ((rec.count ?? 0) > 0 || (waste.count ?? 0) > 0 || (stock.count ?? 0) > 0) {
      return {
        ok: false,
        error: `Satuan pakai tidak bisa diubah karena item ini sudah dipakai di resep, waste, atau catatan stok. Tetap "${current.data.unit}".`,
      };
    }
  }
  // Satuan beli dikunci jika sudah ada belanja: "5" lama berarti 5 kemasan lama. Isi per kemasan boleh diubah.
  const currentPurchase = (current.data.purchase_unit as string | null) ?? null;
  if (currentPurchase !== purchaseUnit) {
    const bought = await supabase
      .from("daily_stock")
      .select("ingredient_id", { count: "exact", head: true })
      .eq("ingredient_id", id)
      .not("bought_qty", "is", null);
    if (bought.error) return DB_DOWN;
    if ((bought.count ?? 0) > 0) {
      return {
        ok: false,
        error: `Satuan beli tidak bisa diubah karena sudah ada catatan belanja. Tetap "${currentPurchase ?? current.data.unit}". Buat item baru bila kemasannya memang berganti.`,
      };
    }
  }

  const { error } = await supabase.from("ingredients").update(itemColumns(parsed.value)).eq("id", id);
  if (pgCode(error) === "23505") return { ok: false, error: `Item "${name}" sudah ada.` };
  if (error) return DB_DOWN;
  return done("Perubahan item disimpan.");
}

export async function setIngredientActive(id: unknown, active: unknown): Promise<ActionResult> {
  if (!(await isPinVerified())) return NEED_PIN;
  if (typeof id !== "string" || typeof active !== "boolean") return { ok: false, error: "Data tidak valid." };
  const { data, error } = await getSupabase().from("ingredients").update({ is_active: active }).eq("id", id).select("name");
  if (error) return DB_DOWN;
  if (!data || data.length === 0) return { ok: false, error: "Item tidak ditemukan. Muat ulang halaman." };
  return done(active ? `"${data[0].name}" aktif lagi.` : `"${data[0].name}" dinonaktifkan.`);
}

export async function deleteIngredient(id: unknown): Promise<ActionResult> {
  if (!(await isPinVerified())) return NEED_PIN;
  if (typeof id !== "string") return { ok: false, error: "Data tidak valid." };
  const { data, error } = await getSupabase().from("ingredients").delete().eq("id", id).select("name");
  if (pgCode(error) === "23503") {
    return {
      ok: false,
      error: "Item ini dipakai di resep, catatan waste, atau catatan stok, jadi tidak bisa dihapus. Nonaktifkan saja.",
    };
  }
  if (error) return DB_DOWN;
  if (!data || data.length === 0) return { ok: false, error: "Item tidak ditemukan. Muat ulang halaman." };
  return done(`Item "${data[0].name}" dihapus.`);
}
