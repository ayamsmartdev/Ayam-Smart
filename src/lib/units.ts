/**
 * Satuan item stok (D-36). Murni → dipakai server, form, dan hitungan.
 * Daftar satuan stok harus sama dengan CHECK `ingredients_unit_check` di 0005_stok_umum.sql.
 */

/** Satuan stok/pakai: satuan resep, sisa, dan waste. Urutan = urutan di pilihan. */
export const STOCK_UNITS = [
  "potong",
  "pcs",
  "buah",
  "butir",
  "lembar",
  "bungkus",
  "porsi",
  "gelas",
  "gram",
  "kg",
  "ml",
  "liter",
] as const;
export type StockUnit = (typeof STOCK_UNITS)[number];

/** Satuan yang dihitung per biji → sisa, isi asli, dan waste harus bilangan bulat. */
const WHOLE_UNITS: ReadonlySet<string> = new Set(["potong", "pcs", "buah", "butir", "lembar", "bungkus", "porsi", "gelas"]);

export function isStockUnit(value: unknown): value is StockUnit {
  return typeof value === "string" && (STOCK_UNITS as readonly string[]).includes(value);
}

export function isWholeUnit(unit: string): boolean {
  return WHOLE_UNITS.has(unit);
}

/**
 * Satuan beli: teks bebas karena tiap UMKM beda (CHECK `ingredients_purchase_unit_check`).
 * Saran ditampilkan sebagai pilihan cepat di pengaturan item.
 */
export const PURCHASE_UNIT_SUGGESTIONS = ["kg", "liter", "pak", "dus", "bal", "ikat", "renteng", "karung"] as const;
export const PURCHASE_UNIT_MAX_LENGTH = 20;

/** Satuan beli yang lazim dibeli setengah (0,5 kg, 1,5 liter). Lainnya dibeli utuh (1 pak, 2 dus). */
const HALF_STEP_PURCHASE_UNITS: ReadonlySet<string> = new Set(["kg", "liter"]);

/** Rapikan satuan beli dari form: huruf kecil, spasi dirapikan; "" → null. */
export function normalizePurchaseUnit(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.replace(/\s+/g, " ").trim().toLowerCase();
  return v.length === 0 ? null : v;
}

/**
 * Kelipatan pembelian untuk rekomendasi: 0,5 untuk kg/liter, selain itu 1.
 * Tanpa satuan beli → dibeli dalam satuan stok, dibulatkan ke atas ke bilangan bulat.
 */
export function purchaseStep(purchaseUnit: string | null): number {
  return purchaseUnit !== null && HALF_STEP_PURCHASE_UNITS.has(purchaseUnit) ? 0.5 : 1;
}
