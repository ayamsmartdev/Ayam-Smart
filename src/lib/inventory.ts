/**
 * Stok umum untuk semua jenis item (D-36): bahan baku dan perlengkapan (styrofoam, kantong, cup, …).
 * Murni (tanpa server/DB) → dipakai server & form, dan mudah dites. Menggantikan `stock.ts` (khusus ayam).
 *
 * Setiap item punya satuan stok (potong, pcs, gram, …) dan opsional satuan beli + isi per satuan beli
 * (ayam 1 kg ≈ 9 potong, styrofoam 1 pak = 50 pcs). Rumus harian sama untuk semua item (D-29):
 *
 *   dibeli (satuan stok) = isi asli yang dicatat; jika kosong = jumlah beli × isi per satuan beli
 *   tersedia             = sisa terakhir + dibeli
 *   terpakai rekap       = Σ porsi kategori × resep              (hanya item yang ada di resep)
 *   sisa seharusnya      = tersedia − terpakai rekap
 *   selisih              = sisa seharusnya − sisa dihitung       (>0: tidak tercatat, <0: lebih dari hitungan)
 *   pemakaian aktual     = tersedia − sisa dihitung              (dasar rekomendasi item tanpa resep)
 *
 * Rekomendasi beli (ARCHITECTURE §7):
 *   kebutuhan    = Σ prediksi(kategori) × resep               (item di resep)
 *                = rata-rata pemakaian aktual/hari × jumlah hari (item dipantau tanpa resep)
 *   rekomendasi  = ceil(kebutuhan × (1 + cadangan%))
 *   beli         = ceil_kelipatan( max(0, rekomendasi − sisa) ÷ isi per satuan beli )
 *                  kelipatan 0,5 untuk kg/liter, 1 untuk satuan beli lain; sisa hanya untuk item dipantau.
 */
import { addDays } from "@/lib/date";
import { isWholeUnit, purchaseStep } from "@/lib/units";

/** Batas input per item per hari (sama dengan CHECK di 0005_stok_umum.sql). */
export const STOCK_LIMITS = { qtyMax: 100_000 } as const;
/** Rata-rata isi per satuan beli dihitung dari belanja beberapa hari terakhir (D-29). */
export const CONVERSION_WINDOW_DAYS = 14;
/** Berapa hari ke belakang dicari sisa terakhir (melewati hari tutup). */
export const LEFTOVER_LOOKBACK_DAYS = 7;
/** Minimal hari pemakaian aktual sebelum dipakai untuk rekomendasi item tanpa resep. */
export const MIN_USAGE_DAYS = 3;

export type StockItemKind = "bahan" | "perlengkapan";

/** Item stok (tabel `ingredients`). */
export type StockItem = {
  id: string;
  name: string;
  /** Satuan stok: satuan resep, sisa, dan waste. */
  unit: string;
  kind: StockItemKind;
  /** Satuan beli (kg, pak, dus, …); null = dibeli dalam satuan stok. */
  purchaseUnit: string | null;
  /** Isi satuan stok per 1 satuan beli dari pengaturan; null jika tanpa satuan beli. */
  unitsPerPurchase: number | null;
  /** Isi per satuan beli tidak tetap (ayam) → isi asli boleh dicatat, rekomendasi memakai rata-rata. */
  contentVaries: boolean;
  /** Dipantau: punya kartu stok (belanja & sisa). */
  trackStock: boolean;
};

/** Stok satu item pada satu tanggal (tabel `daily_stock`). */
export type StockEntry = {
  /** Jumlah dibeli dalam satuan beli (atau satuan stok jika item tanpa satuan beli). */
  boughtQty: number | null;
  /** Isi asli yang didapat dalam satuan stok (opsional, hanya item bersatuan beli). */
  boughtUnits: number | null;
  /** Sisa saat tutup dalam satuan stok. */
  leftover: number | null;
};
export type StockEntryInput = StockEntry & { itemId: string };

export type CleanStockResult =
  | { ok: true; upserts: StockEntryInput[]; clearIds: string[] }
  | { ok: false; error: string };

// Toleransi pembulatan: 1800 × 1,1 di JavaScript = 1980,0000000000002, jangan sampai jadi 1981.
const EPS = 1e-9;
const round2 = (v: number) => Math.round(v * 100) / 100;
const empty = (v: unknown): v is null | undefined => v === null || v === undefined;

/** Dibulatkan ke atas tanpa terpengaruh sisa desimal floating-point. */
export function ceilSafe(value: number): number {
  return Math.ceil(value - EPS);
}

/** Dibulatkan ke atas ke kelipatan `step` (step 0,5: 4,1 → 4,5; 4,5 → 4,5; ≤ 0 → 0). */
export function ceilToStep(value: number, step: number): number {
  if (value <= 0) return 0;
  return ceilSafe(value / step) * step;
}

const fmt = (v: number) => v.toLocaleString("id-ID");

/** Pesan galat untuk satu angka stok, atau null jika valid. */
function checkAmount(value: unknown, label: string, unit: string, whole: boolean): string | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > STOCK_LIMITS.qtyMax) {
    return `${label} harus 0–${fmt(STOCK_LIMITS.qtyMax)} ${unit}.`;
  }
  if (whole && !Number.isInteger(value)) return `${label} harus angka bulat (${unit}).`;
  if (Math.abs(Math.round(value * 100) - value * 100) > 1e-6) return `${label} maksimal 2 angka di belakang koma.`;
  return null;
}

/**
 * Validasi stok dari form. Semua kosong = tidak dicatat (baris lama dihapus).
 * Belanja dan sisa boleh diisi terpisah (pagi belanja, malam sisa).
 * @param items item yang boleh dicatat (hanya item dipantau yang diterima)
 */
export function cleanStockEntries(raw: unknown, items: ReadonlyMap<string, StockItem>): CleanStockResult {
  if (empty(raw)) return { ok: true, upserts: [], clearIds: [] };
  if (!Array.isArray(raw)) return { ok: false, error: "Data stok tidak valid." };

  const upserts: StockEntryInput[] = [];
  const clearIds: string[] = [];
  const seen = new Set<string>();

  for (const entry of raw as Partial<StockEntryInput>[]) {
    const id = entry?.itemId;
    const item = typeof id === "string" ? items.get(id) : undefined;
    if (!item || !item.trackStock || seen.has(item.id)) {
      return { ok: false, error: "Ada item stok yang tidak dikenal. Muat ulang halaman." };
    }
    seen.add(item.id);
    const { boughtQty, boughtUnits, leftover } = entry;
    if (empty(boughtQty) && empty(boughtUnits) && empty(leftover)) {
      clearIds.push(item.id);
      continue;
    }

    const whole = isWholeUnit(item.unit);
    const buyUnit = item.purchaseUnit ?? item.unit;
    // Tanpa satuan beli, jumlah beli = satuan stok → ikut aturan bilangan bulat satuan stok.
    const error =
      (empty(boughtQty) ? null : checkAmount(boughtQty, `Jumlah beli ${item.name}`, buyUnit, item.purchaseUnit === null && whole)) ??
      (empty(boughtUnits)
        ? null
        : item.purchaseUnit === null
          ? `${item.name} dibeli dalam ${item.unit}; cukup isi jumlah beli.`
          : checkAmount(boughtUnits, `Isi didapat ${item.name}`, item.unit, whole)) ??
      (empty(leftover) ? null : checkAmount(leftover, `Sisa ${item.name}`, item.unit, whole));
    if (error) return { ok: false, error };
    if (boughtQty === 0 && typeof boughtUnits === "number" && boughtUnits > 0) {
      return { ok: false, error: `${item.name}: ada isi yang didapat, tapi jumlah belinya 0. Periksa lagi.` };
    }

    upserts.push({
      itemId: item.id,
      boughtQty: empty(boughtQty) ? null : boughtQty,
      boughtUnits: empty(boughtUnits) ? null : boughtUnits,
      leftover: empty(leftover) ? null : leftover,
    });
  }
  return { ok: true, upserts, clearIds };
}

/**
 * Sisa terakhir sebelum suatu tanggal. Hari tutup dilewati (stok tidak berubah);
 * hari buka yang sisanya tidak tercatat memutus rantai → null (tidak ditebak).
 * @param previousDates tanggal sebelumnya, urut dari yang terdekat (kemarin, lusa, …)
 */
export function findPreviousLeftover(
  previousDates: string[],
  leftoverByDate: Record<string, number | null | undefined>,
  closedDates: ReadonlySet<string>,
): number | null {
  for (const d of previousDates) {
    const v = leftoverByDate[d];
    if (typeof v === "number") return v;
    if (!closedDates.has(d)) return null;
  }
  return null;
}

/** Rata-rata isi per satuan beli dari belanja yang jumlah beli & isi aslinya terisi; null jika belum ada. */
export function averageUnitsPerPurchase(rows: Pick<StockEntry, "boughtQty" | "boughtUnits">[]): number | null {
  let qty = 0;
  let units = 0;
  for (const r of rows) {
    if (r.boughtQty && r.boughtQty > 0 && r.boughtUnits !== null) {
      qty += r.boughtQty;
      units += r.boughtUnits;
    }
  }
  return qty > 0 ? units / qty : null;
}

export type Conversion = {
  /** Isi satuan stok per satuan beli yang dipakai hitungan (1 jika tanpa satuan beli). */
  value: number;
  source: "rata-rata" | "setelan" | "satuan-stok";
};

/**
 * Isi per satuan beli untuk hitungan: rata-rata belanja 14 hari jika isinya tidak tetap dan ada datanya,
 * selain itu angka di pengaturan item.
 * @param recent belanja item ini dalam CONVERSION_WINDOW_DAYS terakhir
 */
export function conversionFor(item: StockItem, recent: Pick<StockEntry, "boughtQty" | "boughtUnits">[]): Conversion {
  if (item.purchaseUnit === null) return { value: 1, source: "satuan-stok" };
  const avg = item.contentVaries ? averageUnitsPerPurchase(recent) : null;
  if (avg !== null) return { value: avg, source: "rata-rata" };
  return { value: item.unitsPerPurchase ?? 1, source: "setelan" };
}

export type StockDay = {
  /** Dibeli dalam satuan stok yang dipakai hitungan (asli atau dari jumlah beli); 0 jika tidak belanja. */
  bought: number;
  /** True jika dibeli dihitung dari jumlah beli × isi rata-rata/setelan dan isinya tidak tetap. */
  estimated: boolean;
  /** Isi per satuan beli hari ini (jika jumlah beli & isi asli terisi). */
  conversionToday: number | null;
  /** Null jika sisa terakhir tidak diketahui. */
  available: number | null;
  /** Null jika tersedia tidak diketahui atau terpakai rekap tidak ada. */
  expectedLeftover: number | null;
  /** Null jika sisa seharusnya atau sisa dihitung belum ada. */
  difference: number | null;
  /** Pemakaian aktual dari hitungan stok; null jika tersedia atau sisa dihitung belum ada. */
  used: number | null;
};

/** Dibeli dalam satuan stok: isi asli jika dicatat, selain itu jumlah beli × isi per satuan beli. */
export function boughtInStockUnits(
  entry: Pick<StockEntry, "boughtQty" | "boughtUnits">,
  conversion: number,
  contentVaries: boolean,
  whole: boolean,
): { bought: number; estimated: boolean } {
  if (entry.boughtUnits !== null) return { bought: entry.boughtUnits, estimated: false };
  if (entry.boughtQty !== null && entry.boughtQty > 0) {
    const raw = entry.boughtQty * conversion;
    return { bought: whole ? Math.round(raw) : round2(raw), estimated: contentVaries };
  }
  return { bought: 0, estimated: false };
}

export function computeStockDay(input: {
  previousLeftover: number | null;
  entry: StockEntry;
  /** Isi per satuan beli (lihat `conversionFor`). */
  conversion: number;
  contentVaries: boolean;
  /** Satuan stok dihitung per biji → dibeli hasil konversi dibulatkan ke bilangan bulat. */
  whole: boolean;
  /** Terpakai menurut rekap porsi (Σ porsi × resep); null jika rekap belum diisi atau item tidak di resep. */
  usedByRecap: number | null;
}): StockDay {
  const { previousLeftover, entry, conversion, contentVaries, whole, usedByRecap } = input;
  const { bought, estimated } = boughtInStockUnits(entry, conversion, contentVaries, whole);
  const conversionToday =
    entry.boughtQty && entry.boughtQty > 0 && entry.boughtUnits !== null ? entry.boughtUnits / entry.boughtQty : null;
  const available = previousLeftover === null ? null : round2(previousLeftover + bought);
  const expectedLeftover = available === null || usedByRecap === null ? null : round2(available - usedByRecap);
  const difference = expectedLeftover === null || entry.leftover === null ? null : round2(expectedLeftover - entry.leftover);
  const used = available === null || entry.leftover === null ? null : round2(available - entry.leftover);
  return { bought, estimated, conversionToday, available, expectedLeftover, difference, used };
}

/** Takaran item per porsi tiap kategori dari resep (menuId → takaran). Kosong = item tidak di resep. */
export function perPortionFor(
  recipes: Record<string, { ingredientId: string; qty: number }[]>,
  itemId: string,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [menuId, lines] of Object.entries(recipes)) {
    for (const l of lines) if (l.ingredientId === itemId) out[menuId] = l.qty;
  }
  return out;
}

/** Terpakai menurut rekap: Σ porsi kategori × takaran item per porsi. */
export function usedByRecap(qtyByMenu: Record<string, number>, perPortion: Record<string, number>): number {
  let total = 0;
  for (const [menuId, qty] of Object.entries(perPortion)) total += (qtyByMenu[menuId] ?? 0) * qty;
  return round2(total);
}

/**
 * Hitungan stok harian satu item untuk beberapa tanggal. Tanggal tanpa catatan stok atau bertanda tutup dilewati.
 * @param entries catatan stok item ini per tanggal, termasuk ±7 hari sebelum tanggal pertama (untuk sisa terakhir)
 * @param usedByRecapOn terpakai rekap pada tanggal itu; null jika rekap belum diisi atau item tidak di resep
 */
export function stockDays(input: {
  dates: string[];
  entries: ReadonlyMap<string, StockEntry>;
  closed: ReadonlySet<string>;
  conversion: number;
  contentVaries: boolean;
  whole: boolean;
  usedByRecapOn: (date: string) => number | null;
}): { date: string; day: StockDay }[] {
  const leftoverByDate: Record<string, number | null> = {};
  for (const [d, e] of input.entries) leftoverByDate[d] = e.leftover;
  const out: { date: string; day: StockDay }[] = [];
  for (const date of input.dates) {
    const entry = input.entries.get(date);
    if (!entry || input.closed.has(date)) continue;
    const previousDates = Array.from({ length: LEFTOVER_LOOKBACK_DAYS }, (_, i) => addDays(date, -(i + 1)));
    out.push({
      date,
      day: computeStockDay({
        previousLeftover: findPreviousLeftover(previousDates, leftoverByDate, input.closed),
        entry,
        conversion: input.conversion,
        contentVaries: input.contentVaries,
        whole: input.whole,
        usedByRecap: input.usedByRecapOn(date),
      }),
    });
  }
  return out;
}

/** Rata-rata pemakaian aktual per hari buka; null jika kurang dari MIN_USAGE_DAYS hari terhitung. */
export function averageDailyUsage(days: { day: StockDay }[]): number | null {
  const used = days.map((d) => d.day.used).filter((u): u is number => u !== null);
  if (used.length < MIN_USAGE_DAYS) return null;
  return used.reduce((a, b) => a + b, 0) / used.length;
}

/** Sisa tercatat terakhir s.d. `upTo`; null jika belum pernah dicatat. */
export function latestLeftover(
  entries: ReadonlyMap<string, StockEntry>,
  upTo: string,
): { date: string; value: number } | null {
  let best: { date: string; value: number } | null = null;
  for (const [date, e] of entries) {
    if (date > upTo || e.leftover === null) continue;
    if (!best || date > best.date) best = { date, value: e.leftover };
  }
  return best;
}

export type WasteFact = { date: string; menuId: string | null; ingredientId: string | null; qty: number };

/**
 * Jumlah item terbuang per tanggal (satuan stok):
 * catatan waste item itu + catatan porsi kategori × takaran item itu per porsi (resep).
 */
export function wasteUnitsByDate(
  rows: WasteFact[],
  itemId: string,
  perPortion: Record<string, number>,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const w of rows) {
    const units = w.ingredientId === itemId ? w.qty : w.menuId ? w.qty * (perPortion[w.menuId] ?? 0) : 0;
    if (units > 0) out.set(w.date, round2((out.get(w.date) ?? 0) + units));
  }
  return out;
}

export type RecipeLine = { menuId: string; ingredientId: string; qtyPerPortion: number };

export type ItemNeed = {
  item: StockItem;
  /** Dasar kebutuhan: prediksi × resep, atau rata-rata pemakaian aktual (item dipantau tanpa resep). */
  basis: "resep" | "pemakaian";
  /** Kebutuhan sebelum cadangan (satuan stok). */
  need: number;
  /** Kebutuhan + cadangan, dibulatkan ke atas (satuan stok). */
  recommended: number;
  /** Sisa yang dikurangkan (satuan stok); 0 untuk item yang tidak dipantau. */
  stockUsed: number;
  /** Jumlah yang perlu dibeli dalam `buyUnit`. */
  buyQty: number;
  /** Satuan beli, atau satuan stok jika item tanpa satuan beli. */
  buyUnit: string;
  /** Isi per satuan beli yang dipakai (1 jika tanpa satuan beli). */
  conversion: number;
};

/**
 * Kebutuhan & rekomendasi beli untuk sekumpulan tanggal prediksi.
 * Prediksi tidak dibulatkan sebelum dikalikan resep. Sisa dikurangkan sekali untuk seluruh rentang.
 */
export function itemNeeds(input: {
  /** Jumlah prediksi per kategori untuk tanggal-tanggal yang dihitung. */
  predictedByMenu: Record<string, number>;
  recipes: RecipeLine[];
  items: StockItem[];
  bufferPct: number;
  /** Jumlah tanggal yang dihitung (untuk item tanpa resep: pemakaian/hari × hari). */
  days: number;
  /** Sisa terakhir per item dipantau (satuan stok). */
  leftoverByItem?: Record<string, number>;
  /** Isi per satuan beli per item (hasil `conversionFor`); bawaan angka pengaturan item. */
  conversionByItem?: Record<string, number>;
  /** Rata-rata pemakaian aktual per hari (hasil `averageDailyUsage`) untuk item dipantau tanpa resep. */
  usageByItem?: Record<string, number>;
}): ItemNeed[] {
  const { predictedByMenu, recipes, bufferPct, days } = input;
  const out: ItemNeed[] = [];
  for (const item of input.items) {
    const lines = recipes.filter((r) => r.ingredientId === item.id);
    let basis: ItemNeed["basis"] = "resep";
    let need = lines.reduce((sum, r) => sum + (predictedByMenu[r.menuId] ?? 0) * r.qtyPerPortion, 0);
    if (lines.length === 0) {
      const usage = item.trackStock ? input.usageByItem?.[item.id] : undefined;
      if (usage === undefined) continue;
      basis = "pemakaian";
      need = usage * Math.max(days, 0);
    }
    if (need <= 0) continue;

    const recommended = ceilSafe(need * (1 + bufferPct / 100));
    const stockUsed = item.trackStock ? Math.min(Math.max(0, input.leftoverByItem?.[item.id] ?? 0), recommended) : 0;
    const toBuy = recommended - stockUsed;
    const conversion =
      item.purchaseUnit === null ? 1 : (input.conversionByItem?.[item.id] ?? item.unitsPerPurchase ?? 1);
    const buyQty =
      item.purchaseUnit === null ? ceilToStep(toBuy, 1) : ceilToStep(toBuy / conversion, purchaseStep(item.purchaseUnit));
    out.push({
      item,
      basis,
      need,
      recommended,
      stockUsed,
      buyQty,
      buyUnit: item.purchaseUnit ?? item.unit,
      conversion,
    });
  }
  return out;
}

/** Satu hari di buku stok satu item (satuan stok). */
export type LedgerDay = {
  date: string;
  /** Stok saat buka (penutupan hari sebelumnya). */
  opening: number;
  bought: number;
  /** Terpakai: rekap × resep (atau rata-rata pemakaian) + food waste tercatat. */
  used: number;
  /** Perkiraan sisa saat tutup = buka + dibeli − terpakai (boleh negatif = ada yang tidak tercatat). */
  expected: number;
  /** Hasil stok opname hari itu; null jika tidak dihitung. */
  counted: number | null;
  /** Perkiraan − hitungan (> 0 tidak tercatat, < 0 lebih dari perkiraan); null tanpa hitungan / hitungan pertama. */
  diff: number | null;
  /** Stok saat tutup yang dibawa ke hari berikutnya: hitungan bila ada, selain itu perkiraan (minimal 0). */
  closing: number;
};

export type Ledger = {
  days: LedgerDay[];
  /** Stok saat tutup pada tanggal terakhir. */
  closing: number;
  /** Tanggal stok opname terakhir dalam rentang; null jika belum pernah dihitung (dianggap mulai dari 0). */
  lastCounted: string | null;
  /** True jika `closing` hasil perkiraan (bukan hitungan di tanggal terakhir). */
  estimated: boolean;
};

/**
 * Buku stok otomatis (D-42): stok berkurang sendiri dari rekap × resep dan food waste, bertambah dari belanja,
 * dan dikoreksi setiap ada stok opname (sisa stok yang dihitung). Item yang belum pernah dihitung mulai dari 0.
 * Hari tutup tidak mengurangi stok (kecuali waste yang dicatat).
 * @param usedOn pemakaian di luar waste pada tanggal itu; null = tidak diketahui (0)
 * @param wasteOn food waste tercatat pada tanggal itu (satuan stok)
 */
export function stockLedger(input: {
  from: string;
  end: string;
  entries: ReadonlyMap<string, StockEntry>;
  closed: ReadonlySet<string>;
  conversion: number;
  contentVaries: boolean;
  whole: boolean;
  usedOn: (date: string) => number | null;
  wasteOn?: (date: string) => number;
}): Ledger {
  const days: LedgerDay[] = [];
  let value = 0;
  let lastCounted: string | null = null;
  for (let d = input.from; d <= input.end; d = addDays(d, 1)) {
    const entry = input.entries.get(d);
    const { bought } = entry
      ? boughtInStockUnits(entry, input.conversion, input.contentVaries, input.whole)
      : { bought: 0 };
    const used = round2((input.closed.has(d) ? 0 : (input.usedOn(d) ?? 0)) + (input.wasteOn?.(d) ?? 0));
    const expected = round2(value + bought - used);
    const counted = entry?.leftover ?? null;
    const diff = counted !== null && lastCounted !== null ? round2(expected - counted) : null;
    const closing = counted ?? Math.max(0, expected);
    days.push({ date: d, opening: value, bought, used, expected, counted, diff, closing });
    if (counted !== null) lastCounted = d;
    value = closing;
  }
  return { days, closing: value, lastCounted, estimated: days.at(-1)?.counted == null };
}

/** Baris `daily_stock` (kolom 0005 + kolom lama). */
export type StockRow = {
  bought_qty?: number | string | null;
  bought_units?: number | string | null;
  leftover?: number | string | null;
  bought_kg?: number | string | null;
  bought_pieces?: number | string | null;
  leftover_pieces?: number | string | null;
};

const toNum = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/**
 * Isi stok dari satu baris. Baris yang ditulis versi aplikasi lama (kolom 0005 kosong semua) dibaca dari kolom lama,
 * supaya catatan stok ayam sebelum pindah ke kolom baru tetap terhitung.
 */
export function entryFromRow(r: StockRow): StockEntry {
  const fresh = { boughtQty: toNum(r.bought_qty), boughtUnits: toNum(r.bought_units), leftover: toNum(r.leftover) };
  if (fresh.boughtQty !== null || fresh.boughtUnits !== null || fresh.leftover !== null) return fresh;
  return { boughtQty: toNum(r.bought_kg), boughtUnits: toNum(r.bought_pieces), leftover: toNum(r.leftover_pieces) };
}

/** Kolom `daily_stock` yang dibaca `entryFromRow`. */
export const STOCK_ROW_COLUMNS = "bought_qty, bought_units, leftover, bought_kg, bought_pieces, leftover_pieces";

const fitsLegacy = (v: number | null, max: number, whole: boolean) =>
  v === null || (v >= 0 && v <= max && (!whole || Number.isInteger(v)));

/**
 * Kolom lama (0004) untuk item ayam selama masa transisi D-36 (dibaca forecast & versi aplikasi sebelumnya).
 * Diisi hanya bila nilainya muat di aturan lama (kg ≤ 500, potong bulat ≤ 5000); selain itu kosong.
 */
export function legacyStockColumns(
  isChicken: boolean,
  e: StockEntry,
): { bought_kg: number | null; bought_pieces: number | null; leftover_pieces: number | null } {
  const none = { bought_kg: null, bought_pieces: null, leftover_pieces: null };
  if (!isChicken) return none;
  if (!fitsLegacy(e.boughtQty, 500, false) || !fitsLegacy(e.boughtUnits, 5000, true) || !fitsLegacy(e.leftover, 5000, true)) {
    return none;
  }
  return { bought_kg: e.boughtQty, bought_pieces: e.boughtUnits, leftover_pieces: e.leftover };
}

/**
 * Buku stok satu item dari data mentah: pemakaian = rekap porsi × resep (item di resep) atau rata-rata pemakaian
 * (item tanpa resep), ditambah food waste tercatat (catatan item + porsi kategori × resep).
 */
export function itemLedger(input: {
  item: StockItem;
  perPortion: Record<string, number>;
  entries: ReadonlyMap<string, StockEntry>;
  /** Porsi terjual per kategori per tanggal (tanggal tanpa rekap tidak ada). */
  salesByDate: ReadonlyMap<string, Record<string, number>>;
  closed: ReadonlySet<string>;
  waste: WasteFact[];
  conversion: number;
  from: string;
  end: string;
  /** Rata-rata pemakaian/hari untuk item tanpa resep (null = tidak diketahui, stok tidak berkurang otomatis). */
  usagePerDay?: number | null;
}): Ledger {
  const hasRecipe = Object.keys(input.perPortion).length > 0;
  const wasteBy = wasteUnitsByDate(input.waste, input.item.id, input.perPortion);
  return stockLedger({
    from: input.from,
    end: input.end,
    entries: input.entries,
    closed: input.closed,
    conversion: input.conversion,
    contentVaries: input.item.contentVaries,
    whole: isWholeUnit(input.item.unit),
    usedOn: (d) => {
      if (!hasRecipe) return input.usagePerDay ?? null;
      const sales = input.salesByDate.get(d);
      return sales ? usedByRecap(sales, input.perPortion) : null;
    },
    wasteOn: (d) => wasteBy.get(d) ?? 0,
  });
}
