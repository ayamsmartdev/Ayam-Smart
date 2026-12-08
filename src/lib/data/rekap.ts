import "server-only";
import { addDays, todayWIB } from "@/lib/date";
import { getSupabase } from "@/lib/supabase-server";
import { DATASET } from "@/lib/dataset";

/** Rekap, stok, dan waste ditulis ke dataset aktif (D-37). */
export { DATASET };

/** Rentang tanggal yang boleh direkap: hari ini sampai 30 hari ke belakang (WIB). */
export const REKAP_MAX_DAYS_BACK = 30;

/** Kategori menu aktif (tabel `menus`, D-26). */
export type ActiveMenu = { id: string; name: string; description: string | null };

export type RekapForDate = {
  qtyByMenu: Record<string, number>;
  closed: boolean;
  /** Waktu terakhir rekap porsi disimpan (ISO) atau null jika belum pernah direkap. */
  savedAt: string | null;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Validasi tanggal rekap dari URL/form. Mengembalikan null jika di luar rentang. */
export function parseRekapDate(value: unknown, today = todayWIB()): string | null {
  if (typeof value !== "string" || !DATE_RE.test(value)) return null;
  // Tolak tanggal yang tidak ada di kalender (mis. 2026-02-31).
  if (addDays(value, 0) !== value) return null;
  if (value > today || value < addDays(today, -REKAP_MAX_DAYS_BACK)) return null;
  return value;
}

export async function getActiveMenus(): Promise<ActiveMenu[]> {
  const { data, error } = await getSupabase()
    .from("menus")
    .select("id, name, description")
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

/** Rekap porsi satu tanggal (stok dibaca terpisah lewat `lib/data/stock.ts`). */
export async function getRekap(date: string): Promise<RekapForDate> {
  const supabase = getSupabase();
  const [sales, context] = await Promise.all([
    supabase.from("daily_sales").select("menu_id, qty, updated_at").eq("dataset", DATASET).eq("sale_date", date),
    supabase.from("daily_context").select("tag, updated_at").eq("dataset", DATASET).eq("ctx_date", date).maybeSingle(),
  ]);
  for (const r of [sales, context]) if (r.error) throw r.error;

  const closed = context.data?.tag === "tutup";
  const salesStamps = [
    ...(sales.data ?? []).map((r) => r.updated_at as string),
    ...(closed && context.data ? [context.data.updated_at as string] : []),
  ].sort();

  return {
    qtyByMenu: Object.fromEntries((sales.data ?? []).map((r) => [r.menu_id as string, r.qty as number])),
    closed,
    savedAt: salesStamps.at(-1) ?? null,
  };
}
