/**
 * Panel "Saran hari ini" di Beranda (T-46): saran singkat berbasis aturan dari angka Beranda yang sudah ada.
 * Murni (tanpa database, tanpa query tambahan) — hanya membaca `DashboardSnapshot`.
 */
import type { DashboardSnapshot } from "@/lib/dashboard";
import { formatDayShort, relativeDayLabel } from "@/lib/date";
import { formatNumber, formatPercent } from "@/lib/format";

export type AdviceTone = "warn" | "good" | "info";

export type AdviceItem = {
  /** Kunci stabil untuk React dan tes. */
  id:
    | "risk-short"
    | "risk-safe"
    | "waste"
    | "untracked"
    | "busy"
    | "quiet"
    | "normal"
    | "peak"
    | "leftover"
    | "trend-down";
  tone: AdviceTone;
  title: string;
  detail: string;
  href?: string;
  linkLabel?: string;
};

/** Selisih dari rata-rata harian yang dianggap "lebih ramai / lebih sepi". */
export const DAY_CHANGE_PCT = 15;
/** Food waste ayam (% ayam terpakai) yang dianggap tinggi. */
export const WASTE_HIGH_PCT = 5;
/** Potong ayam tidak tercatat (7 hari) yang mulai perlu dicek. */
export const UNTRACKED_MIN_PIECES = 3;
/** Sisa freezer (dibanding kebutuhan hari fokus) yang dianggap banyak. */
export const LEFTOVER_HIGH_RATIO = 0.5;
/** Penurunan penjualan 7 hari vs 7 hari sebelumnya yang perlu diperhatikan. */
export const TREND_DOWN_PCT = 15;
/** Kekurangan minimal (potong, dan % dari kebutuhan saat ramai) sebelum diberi peringatan; di bawahnya dianggap aman. */
export const RISK_MIN_PIECES = 3;
export const RISK_MIN_PCT = 5;
export const MAX_ADVICE = 4;

const ORDER: AdviceItem["id"][] = [
  "risk-short",
  "waste",
  "untracked",
  "busy",
  "quiet",
  "normal",
  "peak",
  "leftover",
  "trend-down",
  "risk-safe",
];

/**
 * Batas atas penjualan semua kategori pada satu tanggal, relatif terhadap prediksinya.
 * Kisaran per kategori tidak bisa dijumlah langsung, jadi lebarnya digabung secara akar jumlah kuadrat
 * (anggap naik-turun tiap kategori tidak selalu bersamaan). Null jika belum ada kisaran.
 */
export function upperRatio(s: Pick<DashboardSnapshot, "categories">, date: string): number | null {
  let predicted = 0;
  let spread2 = 0;
  let withBand = 0;
  for (const c of s.categories) {
    const p = c.points.find((x) => x.date === date);
    if (!p) continue;
    predicted += p.predicted;
    if (p.upper !== null) {
      spread2 += Math.max(0, p.upper - p.predicted) ** 2;
      withBand += 1;
    }
  }
  if (predicted <= 0 || withBand === 0) return null;
  return (predicted + Math.sqrt(spread2)) / predicted;
}

/** Label hari di tengah kalimat: "besok", "hari ini", atau nama hari apa adanya ("Sabtu"). */
function inlineDay(label: string): string {
  return label === "Besok" || label === "Hari ini" || label === "Kemarin" ? label.toLowerCase() : label;
}

export function buildAdvice(s: DashboardSnapshot): AdviceItem[] {
  if (s.lastDataDate === null) return [];
  const items: AdviceItem[] = [];
  const focus = s.focusDate;
  const dayLabel = focus ? relativeDayLabel(focus, s.today) : "";
  const avg = s.stats.avgPerDay7;

  // ── Risiko stok ayam di hari fokus: tersedia (sisa + beli) vs kebutuhan saat penjualan setinggi batas atas ──
  if (focus) {
    const ratio = upperRatio(s, focus);
    const chicken = s.needs.focus.filter((n) => n.ingredient.isChicken && n.buyKg !== null);
    if (ratio !== null && chicken.length > 0) {
      const short = chicken
        .map((n) => {
          const available = n.stockUsed + (n.buyKg ?? 0) * (n.ingredient.piecesPerKg ?? 0);
          const upper = Math.ceil(n.need * ratio);
          return { n, available, upper, lack: upper - Math.floor(available) };
        })
        .filter((x) => x.lack >= Math.max(RISK_MIN_PIECES, Math.ceil((x.upper * RISK_MIN_PCT) / 100)));
      if (short.length > 0) {
        const x = short[0];
        items.push({
          id: "risk-short",
          tone: "warn",
          title: `Risiko ${x.n.ingredient.name.toLowerCase()} kurang untuk ${inlineDay(dayLabel)}`,
          detail: `Kalau ramai, butuh ±${formatNumber(x.upper)} potong; rencana beli cukup ±${formatNumber(Math.floor(x.available))}. Siapkan ±${formatNumber(x.lack)} potong cadangan.`,
          href: "/bahan",
          linkLabel: "Lihat bahan",
        });
      } else {
        items.push({
          id: "risk-safe",
          tone: "good",
          title: `Stok ayam aman untuk ${inlineDay(dayLabel)}`,
          detail: "Rencana beli sudah menutup kemungkinan ramai.",
        });
      }
    }
  }

  // ── Food waste ayam tinggi → risiko kelebihan stok ──
  const wasteRate = s.stats.waste.ratePct;
  if (wasteRate !== null && wasteRate >= WASTE_HIGH_PCT) {
    items.push({
      id: "waste",
      tone: "warn",
      title: `Ayam terbuang ${formatPercent(wasteRate)} minggu ini`,
      detail:
        s.bufferPct > 5
          ? `Cek penyebabnya. Kalau sering tidak laku, turunkan cadangan dari ${s.bufferPct}%.`
          : "Cek penyebabnya di catatan food waste.",
      href: "/waste",
      linkLabel: "Lihat food waste",
    });
  }

  // ── Selisih stok tidak tercatat ──
  const untracked = s.stats.stockDiff?.untracked ?? null;
  if (untracked !== null && untracked >= UNTRACKED_MIN_PIECES) {
    items.push({
      id: "untracked",
      tone: "warn",
      title: `${formatNumber(untracked, 0, 1)} potong ayam tidak tercatat`,
      detail: "Dalam 7 hari. Pastikan ayam rusak atau dipakai sendiri dicatat.",
      href: "/waste",
      linkLabel: "Catat food waste",
    });
  }

  // ── Hari fokus lebih ramai / lebih sepi dari rata-rata 7 hari ──
  const focusTotal = focus ? s.totalPoints.find((p) => p.date === focus)?.predicted : undefined;
  if (focus && focusTotal !== undefined && avg > 0) {
    const pct = ((focusTotal - avg) / avg) * 100;
    if (pct >= DAY_CHANGE_PCT) {
      items.push({
        id: "busy",
        tone: "info",
        title: `${dayLabel} lebih ramai (+${formatNumber(pct)}%)`,
        detail: `Perkiraan ${formatNumber(Math.round(focusTotal))} porsi, biasanya ${formatNumber(Math.round(avg))}. Siapkan bahan lebih awal.`,
      });
    } else if (pct <= -DAY_CHANGE_PCT) {
      items.push({
        id: "quiet",
        tone: "info",
        title: `${dayLabel} lebih sepi (−${formatNumber(Math.abs(pct))}%)`,
        detail: `Perkiraan ${formatNumber(Math.round(focusTotal))} porsi, biasanya ${formatNumber(Math.round(avg))}. Belanja secukupnya.`,
      });
    } else {
      items.push({
        id: "normal",
        tone: "info",
        title: `${dayLabel} seperti biasa`,
        detail: `Perkiraan ${formatNumber(Math.round(focusTotal))} porsi, rata-rata 7 hari ${formatNumber(Math.round(avg))}.`,
      });
    }
  }

  // ── Hari paling ramai di sisa minggu prediksi (selain hari fokus) ──
  if (focus && avg > 0) {
    const rest = s.totalPoints.filter((p) => p.date > focus);
    const peak = rest.reduce<(typeof rest)[number] | null>((m, p) => (m === null || p.predicted > m.predicted ? p : m), null);
    if (peak && peak.predicted >= avg * (1 + DAY_CHANGE_PCT / 100)) {
      items.push({
        id: "peak",
        tone: "info",
        title: `Paling ramai: ${formatDayShort(peak.date)}`,
        detail: `Perkiraan ${formatNumber(Math.round(peak.predicted))} porsi. Pastikan stok cukup sehari sebelumnya.`,
      });
    }
  }

  // ── Sisa freezer banyak → pakai stok lama dulu ──
  const chickenFocus = s.needs.focus.find((n) => n.ingredient.isChicken && n.buyKg !== null);
  const left = chickenFocus ? s.leftovers.find((l) => l.ingredientId === chickenFocus.ingredient.id) : undefined;
  if (chickenFocus && left && left.date >= s.lastDataDate && left.pieces >= chickenFocus.need * LEFTOVER_HIGH_RATIO) {
    items.push({
      id: "leftover",
      tone: "info",
      title: `Sisa freezer ${formatNumber(left.pieces)} potong`,
      detail: "Pakai stok lama lebih dulu sebelum ayam yang baru dibeli.",
    });
  }

  // ── Penjualan turun dibanding minggu sebelumnya ──
  if (s.stats.soldPrev7 > 0) {
    const change = ((s.stats.sold7 - s.stats.soldPrev7) / s.stats.soldPrev7) * 100;
    if (change <= -TREND_DOWN_PCT) {
      const top = [...s.categories].sort((a, b) => b.last7 - a.last7)[0];
      items.push({
        id: "trend-down",
        tone: "info",
        title: `Penjualan turun ${formatNumber(Math.abs(change))}%`,
        detail: top
          ? `Dibanding 7 hari sebelumnya. Coba tonjolkan ${top.name.toLowerCase()} yang paling laku.`
          : "Dibanding 7 hari sebelumnya.",
      });
    }
  }

  return items.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)).slice(0, MAX_ADVICE);
}
