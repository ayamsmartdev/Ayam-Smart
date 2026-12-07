/**
 * Validasi pengaturan item stok (bahan & perlengkapan) dari form Menu & resep (D-36, D-38). Murni → mudah dites.
 * Aturan sama dengan CHECK di 0005_stok_umum.sql + 0006_satuan_bebas.sql.
 */
import { normalizeUnit, UNIT_MAX_LENGTH } from "@/lib/units";

export const ITEM_KINDS = ["bahan", "perlengkapan"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const ITEM_LIMITS = { nameMax: 80, unitsPerPurchaseMax: 100_000 } as const;

export type ItemInput = {
  name: string;
  kind: ItemKind;
  /** Satuan pakai: satuan resep, sisa, dan waste. */
  unit: string;
  /** Punya kartu stok di halaman Bahan. */
  trackStock: boolean;
  /** Satuan beli (kemasan); null = dibeli dalam satuan pakai. */
  purchaseUnit: string | null;
  /** Isi satuan pakai per 1 satuan beli; null jika tanpa satuan beli. */
  unitsPerPurchase: number | null;
  /** Isi per kemasan tidak selalu sama (ayam per kg) → isi asli boleh dicatat, rekomendasi pakai rata-rata. */
  contentVaries: boolean;
};

export type CleanItemResult = { ok: true; value: ItemInput } | { ok: false; error: string };

const twoDecimals = (v: number) => Math.abs(Math.round(v * 100) - v * 100) <= 1e-6;

export function cleanItemInput(raw: unknown): CleanItemResult {
  const r = (raw ?? {}) as Record<string, unknown>;
  const name = typeof r.name === "string" ? r.name.replace(/\s+/g, " ").trim() : "";
  if (name.length === 0) return { ok: false, error: "Nama item wajib diisi." };
  if (name.length > ITEM_LIMITS.nameMax) return { ok: false, error: `Nama item maksimal ${ITEM_LIMITS.nameMax} karakter.` };

  const kind: ItemKind = r.kind === "perlengkapan" ? "perlengkapan" : "bahan";

  const unit = normalizeUnit(r.unit);
  if (!unit) return { ok: false, error: "Isi satuan pakai (mis. sachet, potong, gram)." };
  if (unit.length > UNIT_MAX_LENGTH) return { ok: false, error: `Satuan pakai maksimal ${UNIT_MAX_LENGTH} karakter.` };

  const trackStock = r.trackStock === true;
  const purchaseUnit = normalizeUnit(r.purchaseUnit);
  if (purchaseUnit === null) {
    return { ok: true, value: { name, kind, unit, trackStock, purchaseUnit: null, unitsPerPurchase: null, contentVaries: false } };
  }
  if (purchaseUnit.length > UNIT_MAX_LENGTH) return { ok: false, error: `Satuan beli maksimal ${UNIT_MAX_LENGTH} karakter.` };
  if (purchaseUnit === unit) {
    return { ok: false, error: `Satuan beli sama dengan satuan pakai (${unit}). Kosongkan satuan beli saja.` };
  }
  const upp = typeof r.unitsPerPurchase === "number" ? r.unitsPerPurchase : Number(String(r.unitsPerPurchase ?? "").replace(",", "."));
  if (!Number.isFinite(upp) || upp <= 0 || upp > ITEM_LIMITS.unitsPerPurchaseMax) {
    return { ok: false, error: `Isi per ${purchaseUnit} harus lebih dari 0 dan maksimal ${ITEM_LIMITS.unitsPerPurchaseMax.toLocaleString("id-ID")} ${unit}.` };
  }
  if (!twoDecimals(upp)) return { ok: false, error: `Isi per ${purchaseUnit} maksimal 2 angka di belakang koma.` };
  return {
    ok: true,
    value: { name, kind, unit, trackStock, purchaseUnit, unitsPerPurchase: Math.round(upp * 100) / 100, contentVaries: r.contentVaries === true },
  };
}

/**
 * Kolom lama `is_chicken` + `pieces_per_kg` (0003) diisi selaras selama masa transisi D-36, supaya halaman yang
 * belum pindah ke rumus umum (Beranda, Waste) tetap benar. Dihapus bersama kolomnya di migrasi kontrak.
 */
export function legacyChickenColumns(v: ItemInput): { is_chicken: boolean; pieces_per_kg: number | null } {
  const n = v.unitsPerPurchase;
  const chicken =
    v.unit === "potong" && v.purchaseUnit === "kg" && v.trackStock && v.contentVaries &&
    n !== null && Number.isInteger(n) && n >= 1 && n <= 20;
  return chicken ? { is_chicken: true, pieces_per_kg: n } : { is_chicken: false, pieces_per_kg: null };
}

/** Kolom database untuk insert/update `ingredients`. */
export function itemColumns(v: ItemInput) {
  return {
    name: v.name,
    kind: v.kind,
    unit: v.unit,
    track_stock: v.trackStock,
    purchase_unit: v.purchaseUnit,
    units_per_purchase: v.unitsPerPurchase,
    content_varies: v.contentVaries,
    ...legacyChickenColumns(v),
  };
}
