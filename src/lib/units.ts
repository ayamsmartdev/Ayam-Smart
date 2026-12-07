/**
 * Satuan item stok (D-36, D-38). Murni → dipakai server, form, dan hitungan.
 * Satuan pakai & satuan beli = teks bebas (tiap UMKM beda: sachet, botol, pack, dus, …), huruf kecil, 1–20 karakter
 * (CHECK `ingredients_unit_check` & `ingredients_purchase_unit_check`). Yang perlu diketahui sistem hanya
 * satuan mana yang boleh desimal (berat/volume); sisanya dihitung per biji → bilangan bulat.
 */

export const UNIT_MAX_LENGTH = 20;

/** Pilihan cepat satuan pakai (satuan resep, sisa, dan waste). Urutan = urutan di pilihan. */
export const STOCK_UNIT_SUGGESTIONS = [
  "potong",
  "pcs",
  "sachet",
  "bungkus",
  "botol",
  "cup",
  "butir",
  "buah",
  "lembar",
  "porsi",
  "gram",
  "ml",
  "kg",
  "liter",
] as const;

/** Pilihan cepat satuan beli (kemasan). */
export const PURCHASE_UNIT_SUGGESTIONS = ["kg", "liter", "pack", "pak", "dus", "bal", "renteng", "ikat", "karung", "jerigen"] as const;

/** Satuan berat/volume → boleh desimal (350,5 gram). Satuan lain dihitung per biji → bilangan bulat. */
const DECIMAL_UNITS: ReadonlySet<string> = new Set(["gram", "gr", "g", "kg", "ons", "ml", "liter", "l", "cc"]);

/** Satuan beli yang lazim dibeli setengah (0,5 kg, 1,5 liter). Lainnya dibeli utuh (1 pack, 2 dus). */
const HALF_STEP_PURCHASE_UNITS: ReadonlySet<string> = new Set(["kg", "liter", "l"]);

/** Rapikan satuan dari form: huruf kecil, spasi dirapikan; "" → null. */
export function normalizeUnit(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.replace(/\s+/g, " ").trim().toLowerCase();
  return v.length === 0 ? null : v;
}

/** Nama lama, dipakai sebelum D-38. */
export const normalizePurchaseUnit = normalizeUnit;

export function isWholeUnit(unit: string): boolean {
  return !DECIMAL_UNITS.has(unit);
}

/**
 * Kelipatan pembelian untuk rekomendasi: 0,5 untuk kg/liter, selain itu 1.
 * Tanpa satuan beli → dibeli dalam satuan pakai, dibulatkan ke atas ke bilangan bulat.
 */
export function purchaseStep(purchaseUnit: string | null): number {
  return purchaseUnit !== null && HALF_STEP_PURCHASE_UNITS.has(purchaseUnit) ? 0.5 : 1;
}
