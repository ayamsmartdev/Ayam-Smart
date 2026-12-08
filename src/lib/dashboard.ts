/**
 * Menyusun angka Beranda, Prediksi, dan Bahan dari data tersimpan + hasil forecast terakhir (T-19, T-20).
 * Murni (tanpa database), dipakai `lib/data/dashboard.ts` dan bisa dites langsung.
 */
import { addDays } from "@/lib/date";
import {
  averageDailyUsage,
  CONVERSION_WINDOW_DAYS,
  conversionFor,
  type ItemNeed,
  itemNeeds,
  itemLedger,
  latestLeftover,
  type RecipeLine,
  type StockEntry,
  type StockItem,
  stockDays,
  usedByRecap,
  perPortionFor,
  wasteUnitsByDate,
  type WasteFact,
} from "@/lib/inventory";
import { isWholeUnit } from "@/lib/units";

export type ChartPoint = {
  date: string;
  actual: number | null;
  predicted: number | null;
  band: [number, number] | null;
};

export type ForecastPoint = { date: string; predicted: number; lower: number | null; upper: number | null };

/** Bentuk hasil forecast tersimpan yang dibutuhkan (sama dengan `LatestForecast` di forecast-client). */
export type StoredForecast = {
  last: { status: "ok" | "failed"; createdAt: string; error: string | null } | null;
  ok: {
    createdAt: string;
    startDate: string;
    horizon: number;
    menus: Record<
      string,
      {
        model: string | null;
        error_pct: number | null;
        data_days: number;
        warnings: string[];
        baseline_error_pct?: number | null;
        alpha?: number | null;
        factors?: { key: string; effect: number }[];
      }
    >;
    points: (ForecastPoint & { menuId: string })[];
  } | null;
};

export type DashboardInput = {
  today: string;
  menus: { id: string; name: string }[];
  /** Penjualan ±60 hari terakhir (hari tutup tidak ada barisnya). */
  sales: { date: string; menuId: string; qty: number }[];
  closedDates: string[];
  forecast: StoredForecast;
  /** Semua item aktif (bahan & perlengkapan, D-36). */
  ingredients: StockItem[];
  recipes: Record<string, { ingredientId: string; qty: number }[]>;
  bufferPct: number;
  /** Catatan stok item ±60 hari terakhir (buku stok, D-42). */
  stock: { date: string; ingredientId: string; entry: StockEntry }[];
  /** Catatan food waste ±60 hari terakhir (T-21). */
  waste: WasteFact[];
};

export type CategoryView = {
  id: string;
  name: string;
  last7: number;
  model: string | null;
  errorPct: number | null;
  /** Error rata-rata 7 hari sebagai pembanding (null jika belum diuji / run lama). */
  baselineErrorPct: number | null;
  factors: { key: string; effect: number }[];
  dataDays: number;
  warnings: string[];
  points: ForecastPoint[];
};

/** Stok item dipantau saat ini (stok berjalan, T-43 2b-2). */
export type LeftoverInfo = {
  ingredientId: string;
  name: string;
  unit: string;
  /** Stok tersedia (satuan stok). */
  qty: number;
  /** Tanggal stok opname terakhir; null jika belum pernah dihitung. */
  date: string | null;
  /** True jika angka = hitungan terakhir + belanja − pemakaian sesudahnya (perkiraan). */
  estimated: boolean;
};

/** Selisih stok opname 7 hari satu item dipantau yang ada di resep (D-29, D-42). */
export type StockCheck = {
  ingredientId: string;
  name: string;
  unit: string;
  /** Σ selisih stok opname 7 hari (perkiraan sudah dikurangi waste): > 0 tidak tercatat, < 0 lebih dari perkiraan. */
  untracked: number;
  days: number;
  /** Terpakai menurut rekap pada hari-hari itu (pembanding besar kecilnya selisih). */
  used: number;
};

/** Food waste 7 hari per item (catatan item + porsi kategori × resep). */
export type WasteByItem = {
  ingredientId: string;
  name: string;
  unit: string;
  qty: number;
  /** qty ÷ (terpakai rekap + qty) × 100; null jika item tidak terpakai di rekap. */
  ratePct: number | null;
};

export type DashboardSnapshot = {
  today: string;
  tomorrow: string;
  lastDataDate: string | null;
  forecast: {
    createdAt: string;
    startDate: string;
    endDate: string;
    /** Ada rekap baru (tanggal ≥ start) setelah prediksi dihitung. */
    stale: boolean;
  } | null;
  lastFailed: { at: string; error: string } | null;
  /** Tanggal yang dipakai kartu utama: besok jika ada di prediksi, selain itu titik terdekat ≥ hari ini. */
  focusDate: string | null;
  categories: CategoryView[];
  totalPoints: { date: string; predicted: number }[];
  chart: ChartPoint[];
  needs: { focus: ItemNeed[]; week: ItemNeed[]; weekRange: [string, string] | null };
  leftovers: LeftoverInfo[];
  stats: {
    sold7: number;
    soldPrev7: number;
    openDays7: number;
    avgPerDay7: number;
    /** Selisih stok 7 hari per item dipantau yang ada di resep (semua, belum disaring). */
    stockCheck: StockCheck[];
    /** Food waste 7 hari s.d. tanggal data terakhir: jumlah catatan + per item (tingkat tertinggi dulu). */
    waste: { records: number; items: WasteByItem[] };
  };
  bufferPct: number;
  /** Kesiapan data (D-44): jumlah hari rekap (hari buka) dan apakah prediksi masih memakai perkiraan pemilik. */
  readiness: { days: number; withEstimate: boolean };
  /** Perkiraan error gabungan semua kategori (%) untuk tanda kepercayaan; null jika belum diuji. */
  accuracyPct: number | null;
};

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const round2 = (v: number) => Math.round(v * 100) / 100;
const CHART_DAYS = 30;
/** Tahapan kesiapan data (sama dengan forecasting/run.py): data penuh, akurasi diuji, machine learning. */
export const READY_STEPS = { own: 7, tested: 14, ml: 28 } as const;
/** Rentang buku stok (D-42): stok opname terakhir dicari sampai 60 hari ke belakang; sebelum itu dianggap 0. */
export const LEDGER_DAYS = 60;

export function buildDashboard(input: DashboardInput): DashboardSnapshot {
  const { today, menus, forecast, bufferPct } = input;
  const tomorrow = addDays(today, 1);
  const closed = new Set(input.closedDates);
  const sales = input.sales.filter((s) => !closed.has(s.date) && s.date <= today);

  // Penjualan per tanggal (total & per kategori).
  const totalByDate = new Map<string, number>();
  const byDateMenu = new Map<string, Record<string, number>>();
  for (const s of sales) {
    totalByDate.set(s.date, (totalByDate.get(s.date) ?? 0) + s.qty);
    (byDateMenu.get(s.date) ?? byDateMenu.set(s.date, {}).get(s.date)!)[s.menuId] = s.qty;
  }
  const lastDataDate = [...totalByDate.keys()].sort().at(-1) ?? null;
  const window7 = lastDataDate ? Array.from({ length: 7 }, (_, i) => addDays(lastDataDate, -i)) : [];
  const windowPrev7 = lastDataDate ? Array.from({ length: 7 }, (_, i) => addDays(lastDataDate, -7 - i)) : [];

  // ── Prediksi ──
  const ok = forecast.ok;
  const points = ok?.points ?? [];
  const pointDates = [...new Set(points.map((p) => p.date))].sort();
  const focusDate = pointDates.includes(tomorrow) ? tomorrow : (pointDates.find((d) => d >= today) ?? null);
  const futureDates = focusDate ? pointDates.filter((d) => d >= focusDate) : [];

  const categories: CategoryView[] = menus.map((m) => {
    const summary = ok?.menus[m.id];
    return {
      id: m.id,
      name: m.name,
      last7: sum(window7.map((d) => byDateMenu.get(d)?.[m.id] ?? 0)),
      model: summary?.model ?? null,
      errorPct: summary?.error_pct ?? null,
      baselineErrorPct: summary?.baseline_error_pct ?? null,
      factors: summary?.factors ?? [],
      dataDays: summary?.data_days ?? 0,
      warnings: summary?.warnings ?? [],
      points: points
        .filter((p) => p.menuId === m.id)
        .map(({ date, predicted, lower, upper }) => ({ date, predicted, lower, upper })),
    };
  });
  const activeIds = new Set(menus.map((m) => m.id));
  const totalPoints = pointDates.map((date) => ({
    date,
    predicted: sum(points.filter((p) => p.date === date && activeIds.has(p.menuId)).map((p) => p.predicted)),
  }));

  // ── Grafik: 30 hari aktual + prediksi total (tanpa kisaran: kisaran per kategori tidak bisa dijumlah) ──
  const chart: ChartPoint[] = [];
  if (lastDataDate) {
    for (let i = CHART_DAYS - 1; i >= 0; i--) {
      const date = addDays(lastDataDate, -i);
      chart.push({ date, actual: totalByDate.get(date) ?? null, predicted: null, band: null });
    }
    // Sambungkan garis prediksi ke titik aktual terakhir jika prediksi mulai tepat sehari sesudahnya.
    if (ok && ok.startDate === addDays(lastDataDate, 1)) chart[chart.length - 1].predicted = chart[chart.length - 1].actual;
  }
  for (const p of totalPoints) {
    if (lastDataDate && p.date <= lastDataDate) continue;
    chart.push({ date: p.date, actual: null, predicted: Math.round(p.predicted), band: null });
  }

  // ── Stok item dipantau (D-36): isi per kemasan, stok berjalan, selisih 7 hari, pemakaian rata-rata ──
  const perPortionBy = new Map(input.ingredients.map((i) => [i.id, perPortionFor(input.recipes, i.id)]));
  const entriesBy = new Map<string, Map<string, StockEntry>>();
  for (const s of input.stock) {
    if (s.date > today) continue;
    (entriesBy.get(s.ingredientId) ?? entriesBy.set(s.ingredientId, new Map()).get(s.ingredientId)!).set(s.date, s.entry);
  }
  /** Terpakai menurut rekap (porsi × resep) pada satu tanggal; null jika tutup, belum direkap, atau tidak di resep. */
  const recapOn = (perPortion: Record<string, number>) => (d: string) => {
    if (closed.has(d) || Object.keys(perPortion).length === 0) return null;
    const daySales = byDateMenu.get(d);
    return daySales ? usedByRecap(daySales, perPortion) : null;
  };
  const end = lastDataDate ?? today;
  const days14 = Array.from({ length: CONVERSION_WINDOW_DAYS }, (_, i) => addDays(end, -(CONVERSION_WINDOW_DAYS - 1) + i));
  const convFrom = addDays(today, -(CONVERSION_WINDOW_DAYS - 1));

  const in7 = new Set(window7);
  const leftovers: LeftoverInfo[] = [];
  const stockCheck: StockCheck[] = [];
  const conversionByItem: Record<string, number> = {};
  const usageByItem: Record<string, number> = {};
  const leftoverByItem: Record<string, number> = {};
  for (const item of input.ingredients) {
    const perPortion = perPortionBy.get(item.id) ?? {};
    const entries = entriesBy.get(item.id) ?? new Map<string, StockEntry>();
    const conv = conversionFor(
      item,
      [...entries].filter(([d]) => d >= convFrom).map(([, e]) => e),
    ).value;
    conversionByItem[item.id] = conv;
    if (!item.trackStock) continue;

    const whole = isWholeUnit(item.unit);
    const hasRecipe = Object.keys(perPortion).length > 0;
    const recap = recapOn(perPortion);
    const common = { entries, closed, conversion: conv, contentVaries: item.contentVaries, whole };
    const usage = hasRecipe ? null : averageDailyUsage(stockDays({ ...common, dates: days14, usedByRecapOn: recap }));
    if (usage !== null) usageByItem[item.id] = usage;

    // Buku stok otomatis (D-42) s.d. tanggal data terakhir, atau s.d. stok opname terbaru bila sesudahnya.
    const counted = latestLeftover(entries, today);
    const ledgerEnd = counted && counted.date > end ? counted.date : end;
    const ledger = itemLedger({
      item,
      perPortion,
      entries,
      salesByDate: byDateMenu,
      closed,
      waste: input.waste,
      conversion: conv,
      from: addDays(end, -(LEDGER_DAYS - 1)),
      end: ledgerEnd,
      usagePerDay: usage,
    });
    leftovers.push({
      ingredientId: item.id,
      name: item.name,
      unit: item.unit,
      qty: ledger.closing,
      date: ledger.lastCounted,
      estimated: ledger.estimated,
    });
    leftoverByItem[item.id] = ledger.closing;

    // Selisih dari stok opname 7 hari terakhir (waste sudah ikut dikurangkan di perkiraan).
    if (hasRecipe) {
      const checks = ledger.days.filter((d) => in7.has(d.date) && d.diff !== null);
      if (checks.length > 0) {
        stockCheck.push({
          ingredientId: item.id,
          name: item.name,
          unit: item.unit,
          untracked: round2(sum(checks.map((d) => d.diff ?? 0))),
          days: checks.length,
          used: sum(window7.map((d) => recap(d) ?? 0)),
        });
      }
    }
  }

  // ── Kebutuhan & rekomendasi beli (§7): prediksi × resep + cadangan − stok tersedia, dalam satuan beli ──
  const needRecipes: RecipeLine[] = Object.entries(input.recipes).flatMap(([menuId, items]) =>
    items.map((r) => ({ menuId, ingredientId: r.ingredientId, qtyPerPortion: r.qty })),
  );
  const predictedBy = (dates: string[]) => {
    const out: Record<string, number> = {};
    for (const p of points) if (dates.includes(p.date) && activeIds.has(p.menuId)) out[p.menuId] = (out[p.menuId] ?? 0) + p.predicted;
    return out;
  };
  const needs = (dates: string[]) =>
    dates.length === 0
      ? []
      : itemNeeds({
          predictedByMenu: predictedBy(dates),
          recipes: needRecipes,
          items: input.ingredients,
          bufferPct,
          days: dates.length,
          leftoverByItem,
          conversionByItem,
          usageByItem,
        });

  // ── Food waste 7 hari s.d. tanggal data terakhir, per item ──
  const waste7 = input.waste.filter((w) => in7.has(w.date));
  const wasteItems: WasteByItem[] = [];
  for (const item of input.ingredients) {
    const perPortion = perPortionBy.get(item.id) ?? {};
    const qty = round2(sum([...wasteUnitsByDate(waste7, item.id, perPortion).values()]));
    if (qty <= 0) continue;
    const recap = recapOn(perPortion);
    const used = sum(window7.map((d) => recap(d) ?? 0));
    wasteItems.push({
      ingredientId: item.id,
      name: item.name,
      unit: item.unit,
      qty,
      ratePct: used > 0 ? (qty / (used + qty)) * 100 : null,
    });
  }
  wasteItems.sort((a, b) => (b.ratePct ?? -1) - (a.ratePct ?? -1) || b.qty - a.qty);

  const failedIsNewest =
    forecast.last?.status === "failed" && (!ok || forecast.last.createdAt > ok.createdAt);
  const sold7 = sum(window7.map((d) => totalByDate.get(d) ?? 0));
  const openDays7 = window7.filter((d) => totalByDate.has(d)).length;

  return {
    today,
    tomorrow,
    lastDataDate,
    forecast: ok
      ? {
          createdAt: ok.createdAt,
          startDate: ok.startDate,
          endDate: addDays(ok.startDate, Math.max(ok.horizon, 1) - 1),
          stale: lastDataDate !== null && lastDataDate >= ok.startDate,
        }
      : null,
    lastFailed:
      failedIsNewest && forecast.last
        ? { at: forecast.last.createdAt, error: forecast.last.error ?? "Penyebab tidak diketahui." }
        : null,
    focusDate,
    categories,
    totalPoints,
    chart,
    needs: {
      focus: needs(focusDate ? [focusDate] : []),
      week: needs(futureDates),
      weekRange: futureDates.length > 0 ? [futureDates[0], futureDates[futureDates.length - 1]] : null,
    },
    leftovers,
    stats: {
      sold7,
      soldPrev7: sum(windowPrev7.map((d) => totalByDate.get(d) ?? 0)),
      openDays7,
      avgPerDay7: openDays7 > 0 ? sold7 / openDays7 : 0,
      stockCheck,
      waste: { records: waste7.length, items: wasteItems },
    },
    bufferPct,
    readiness: {
      days: totalByDate.size,
      withEstimate: categories.some((c) => c.model === "awal" || c.model === "campuran"),
    },
    accuracyPct: combinedErrorPct(categories),
  };
}

/** Nama model untuk ditampilkan (§6.2). */
export function modelLabel(model: string | null): string {
  if (model === "ridge") return "Ridge regression (machine learning)";
  if (model === "ma7") return "Rata-rata 7 hari (data belum cukup untuk machine learning)";
  if (model === "campuran") return "Perkiraan pemilik + data awal (data belum 7 hari)";
  if (model === "awal") return "Perkiraan pemilik (belum ada data penjualan)";
  if (model === "snaive") return "Pola minggu lalu"; // hanya di hasil lama sebelum D-33
  return "Belum ada";
}

const DAY_NAMES = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const FACTOR_LABELS: Record<string, string> = {
  tgl_1_5: "Tanggal 1–5 (awal bulan)",
  tgl_6_10: "Tanggal 6–10",
  tag_ramai: "Hari ditandai ramai",
  tag_sepi: "Hari ditandai sepi",
  tag_libur: "Hari libur",
  tag_gajian: "Hari gajian",
  tren: "Tren",
};

/** Nama faktor Ridge (§6.2) untuk ditampilkan; hari_0 = Senin (weekday Python). */
export function factorLabel(key: string): string {
  const day = /^hari_([0-6])$/.exec(key);
  if (day) return DAY_NAMES[Number(day[1])];
  return FACTOR_LABELS[key] ?? key;
}

/**
 * Faktor yang cukup menonjol untuk ditampilkan: |pengaruh| ≥ max(0,5 porsi, 5% rata-rata prediksi),
 * urut dari yang terbesar. Faktor kecil di bawah ambang lebih mungkin kebetulan daripada pola.
 */
export function notableFactors(factors: { key: string; effect: number }[], avgPredicted: number) {
  const min = Math.max(0.5, 0.05 * avgPredicted);
  return factors.filter((f) => Math.abs(f.effect) >= min).sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
}

/** Selisih stok minimal (7 hari) yang perlu diperhatikan: 3 untuk satuan per biji, 5% pemakaian untuk berat/volume. */
export const STOCK_DIFF_MIN_WHOLE = 3;
export const STOCK_DIFF_MIN_PCT = 5;

/** True jika selisih stok satu item cukup besar untuk ditampilkan/diberi saran. */
export function isNotableDiff(c: Pick<StockCheck, "untracked" | "unit" | "used">): boolean {
  const min = isWholeUnit(c.unit) ? STOCK_DIFF_MIN_WHOLE : Math.max((c.used * STOCK_DIFF_MIN_PCT) / 100, 1e-9);
  return Math.abs(c.untracked) >= min;
}

/** Kebutuhan + stok sekarang + berapa hari stok cukup, untuk mengurutkan daftar belanja (D-43). */
export type RankedNeed = ItemNeed & {
  /** Stok tersedia (satuan stok); 0 untuk item yang tidak dipantau. */
  stock: number;
  /** Stok ÷ kebutuhan per hari (hari); 0 bila stok kosong. */
  cover: number;
  /**
   * Menipis: perlu dibeli dan stok masih ada tapi kurang dari kebutuhan sehari. Stok 0 tidak ditandai (bisa memang
   * habis, bisa belum pernah dicatat) supaya label tidak muncul di semua item saat aplikasi baru dipakai.
   */
  low: boolean;
};

/**
 * Urutan belanja: item yang perlu dibeli dulu, mulai dari yang stoknya paling cepat habis (stok ÷ kebutuhan/hari);
 * kebutuhan sudah memuat prediksi (hari ramai → kebutuhan besar → stok cepat habis). Item yang stoknya cukup di akhir.
 * @param days jumlah hari yang dicakup `needs` (1 untuk hari fokus, 7 untuk total 7 hari)
 */
export function rankNeeds(needs: ItemNeed[], leftovers: LeftoverInfo[], days = 1): RankedNeed[] {
  const stockBy = new Map(leftovers.map((l) => [l.ingredientId, l.qty]));
  return needs
    .map((n) => {
      const stock = stockBy.get(n.item.id) ?? 0;
      const perDay = n.need / Math.max(days, 1);
      const cover = perDay > 0 ? stock / perDay : Number.POSITIVE_INFINITY;
      return { ...n, stock, cover, low: n.buyQty > 0 && stock > 0 && stock < perDay };
    })
    .sort(
      (a, b) =>
        Number(b.buyQty > 0) - Number(a.buyQty > 0) ||
        a.cover - b.cover ||
        a.item.name.localeCompare(b.item.name, "id"),
    );
}

/** Tingkat akurasi dari error rata-rata (WAPE %). Batas dipilih untuk penjualan harian warung, bukan standar baku. */
export type AccuracyLevel = "akurat" | "cukup" | "kurang";
export const ACCURACY_LIMITS = { akurat: 15, cukup: 30 } as const;
export const ACCURACY_LABEL: Record<AccuracyLevel, string> = {
  akurat: "Akurat",
  cukup: "Cukup akurat",
  kurang: "Kurang akurat",
};

/** Batas meleset dalam porsi/hari untuk kategori kecil (2 porsi/hari: meleset 1 porsi = 50%, tapi tetap terpakai). */
export const ACCURACY_PORSI_LIMITS = { akurat: 1, cukup: 3 } as const;

const RANK: Record<AccuracyLevel, number> = { akurat: 0, cukup: 1, kurang: 2 };

/**
 * Tingkat akurasi. Dengan `porsiPerDay` (meleset rata-rata dalam porsi/hari) dipakai yang lebih baik dari ukuran %
 * dan ukuran porsi, supaya kategori kecil tidak terlihat "kurang akurat" hanya karena persennya besar.
 * `byPorsi` = tingkat ditentukan ukuran porsi (tampilkan porsi, bukan %).
 */
export function accuracyOf(
  pct: number | null,
  porsiPerDay?: number | null,
): { level: AccuracyLevel; byPorsi: boolean } | null {
  if (pct === null || !Number.isFinite(pct)) return null;
  const byPct: AccuracyLevel = pct <= ACCURACY_LIMITS.akurat ? "akurat" : pct <= ACCURACY_LIMITS.cukup ? "cukup" : "kurang";
  if (porsiPerDay == null || !Number.isFinite(porsiPerDay)) return { level: byPct, byPorsi: false };
  const byAbs: AccuracyLevel =
    porsiPerDay <= ACCURACY_PORSI_LIMITS.akurat ? "akurat" : porsiPerDay <= ACCURACY_PORSI_LIMITS.cukup ? "cukup" : "kurang";
  return RANK[byAbs] < RANK[byPct] ? { level: byAbs, byPorsi: true } : { level: byPct, byPorsi: false };
}

export function accuracyLevel(pct: number | null): AccuracyLevel | null {
  return accuracyOf(pct)?.level ?? null;
}

/**
 * Perkiraan error gabungan semua kategori (%): meleset per kategori dalam porsi (WAPE × porsi 7 hari) digabung
 * akar jumlah kuadrat, dibagi total porsi. Anggapan: naik-turun antar kategori tidak selalu bersamaan, sehingga
 * meleset sebagian saling menutup (kategori kecil yang persentasenya besar hanya menyumbang sedikit porsi).
 * Null jika belum ada kategori yang diuji. Dicek ulang dengan prediksi vs penjualan nyata setelah dipakai beberapa minggu.
 */
export function combinedErrorPct(categories: Pick<CategoryView, "errorPct" | "last7">[]): number | null {
  const tested = categories.filter((c) => c.errorPct !== null && c.last7 > 0);
  const total = sum(tested.map((c) => c.last7));
  if (tested.length === 0 || total <= 0) return null;
  const spread = Math.sqrt(sum(tested.map((c) => (((c.errorPct ?? 0) / 100) * c.last7) ** 2)));
  return (spread / total) * 100;
}
