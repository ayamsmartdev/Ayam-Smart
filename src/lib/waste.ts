/**
 * Food waste (F7, T-21): validasi input. Murni, dipakai server & form.
 * Satu catatan = porsi kategori menu ATAU bahan (CHECK `num_nonnulls(menu_id, ingredient_id) = 1`).
 */
import { isWholeUnit } from "@/lib/units";

export const WASTE_REASONS = ["tidak_laku", "rusak", "kedaluwarsa", "lainnya"] as const;
export type WasteReason = (typeof WASTE_REASONS)[number];
export const WASTE_REASON_LABEL: Record<WasteReason, string> = {
  tidak_laku: "Tidak laku",
  rusak: "Rusak",
  kedaluwarsa: "Kedaluwarsa",
  lainnya: "Lainnya",
};
export const WASTE_LIMITS = { qtyMax: 100_000, noteMax: 200 } as const;

export type WasteKind = "menu" | "bahan";
export type WasteInput = {
  kind: WasteKind;
  itemId: string;
  qty: number;
  reason: WasteReason;
  note: string | null;
};

/**
 * @param units satuan tiap item yang boleh dipilih: kategori → "porsi", bahan → satuannya.
 */
export function cleanWasteInput(
  raw: unknown,
  units: { menu: Map<string, string>; bahan: Map<string, string> },
): { ok: true; value: WasteInput } | { ok: false; error: string } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const kind = r.kind;
  if (kind !== "menu" && kind !== "bahan") return { ok: false, error: "Pilih jenis: porsi menu atau bahan." };
  const itemId = typeof r.itemId === "string" ? r.itemId : "";
  const unit = units[kind].get(itemId);
  if (!unit) return { ok: false, error: kind === "menu" ? "Pilih kategori menu." : "Pilih bahan." };
  const qty = r.qty;
  if (typeof qty !== "number" || !Number.isFinite(qty) || qty <= 0 || qty > WASTE_LIMITS.qtyMax) {
    return { ok: false, error: `Jumlah harus lebih dari 0 dan maksimal ${WASTE_LIMITS.qtyMax.toLocaleString("id-ID")}.` };
  }
  // Toleransi floating-point: 0,29 × 100 = 28,999999999999996.
  if (Math.abs(qty * 100 - Math.round(qty * 100)) > 1e-6) {
    return { ok: false, error: "Jumlah maksimal 2 angka desimal." };
  }
  if (isWholeUnit(unit) && !Number.isInteger(qty)) {
    return { ok: false, error: `Jumlah ${unit} harus bilangan bulat.` };
  }
  if (!WASTE_REASONS.includes(r.reason as WasteReason)) return { ok: false, error: "Pilih alasan." };
  const note = typeof r.note === "string" ? r.note.replace(/\s+/g, " ").trim() : "";
  if (note.length > WASTE_LIMITS.noteMax) {
    return { ok: false, error: `Catatan maksimal ${WASTE_LIMITS.noteMax} karakter.` };
  }
  return { ok: true, value: { kind, itemId, qty, reason: r.reason as WasteReason, note: note || null } };
}

export type WasteFact = { date: string; menuId: string | null; ingredientId: string | null; qty: number };
