/**
 * Panel "Saran hari ini" di Beranda (T-46): saran singkat berbasis aturan dari angka Beranda yang sudah ada.
 * Murni (tanpa database, tanpa query tambahan) — hanya membaca `DashboardSnapshot`.
 */
import { type DashboardSnapshot, isNotableDiff } from "@/lib/dashboard";
import { addDays, formatDayShort, relativeDayLabel } from "@/lib/date";
import { formatNumber, formatPercent, formatQuantity } from "@/lib/format";
import { isWholeUnit } from "@/lib/units";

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
    | "covered"
    | "trend-down"
    | "so-due";
  tone: AdviceTone;
  title: string;
  detail: string;
  href?: string;
  linkLabel?: string;
};

/** Selisih dari rata-rata harian yang dianggap "lebih ramai / lebih sepi". */
export const DAY_CHANGE_PCT = 15;
/** Food waste satu item (% dari item itu yang terpakai) yang dianggap tinggi. */
export const WASTE_HIGH_PCT = 5;
/** Penurunan penjualan 7 hari vs 7 hari sebelumnya yang perlu diperhatikan. */
export const TREND_DOWN_PCT = 15;
/** Kekurangan minimal (3 untuk satuan per biji, dan 5% dari kebutuhan saat ramai) sebelum diberi peringatan. */
export const RISK_MIN_PIECES = 3;
export const RISK_MIN_PCT = 5;
export const MAX_ADVICE = 4;
/** Item dipantau yang tidak di-stok opname lebih dari sekian hari diberi pengingat. */
export const SO_REMINDER_DAYS = 7;

const ORDER: AdviceItem["id"][] = [
  "risk-short",
  "waste",
  "untracked",
  "busy",
  "quiet",
  "normal",
  "peak",
  "covered",
  "trend-down",
  "so-due",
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

/** Bilangan bulat untuk satuan per biji (ke atas, atau ke bawah untuk "yang tersedia"); berat/volume dibulatkan wajar. */
function roundFor(value: number, unit: string, down = false): number {
  if (isWholeUnit(unit)) return down ? Math.floor(value) : Math.ceil(value - 1e-9);
  // Berat/volume: bulat untuk angka ≥ 10 (424 g, bukan 424,11 g), 2 desimal untuk angka kecil.
  return Math.abs(value) >= 10 ? Math.round(value) : Math.round(value * 100) / 100;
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

  // ── Risiko kurang di hari fokus: tersedia (stok + rencana beli) vs kebutuhan saat penjualan setinggi batas atas ──
  if (focus) {
    const ratio = upperRatio(s, focus);
    const resep = s.needs.focus.filter((n) => n.basis === "resep");
    // Stok sebenarnya (bukan `stockUsed`, yang dibatasi setinggi rekomendasi) + rencana beli.
    const stockBy = new Map(s.leftovers.map((l) => [l.ingredientId, l.qty]));
    if (ratio !== null && resep.length > 0) {
      const short = resep
        .map((n) => {
          const whole = isWholeUnit(n.item.unit);
          const available = (stockBy.get(n.item.id) ?? n.stockUsed) + n.buyQty * n.conversion;
          const upper = n.need * ratio;
          const lack = whole ? Math.ceil(upper) - Math.floor(available) : upper - available;
          const min = Math.max(whole ? RISK_MIN_PIECES : 0, (upper * RISK_MIN_PCT) / 100);
          return { n, available, upper, lack, share: lack / upper, ok: lack < min || lack <= 0 };
        })
        .filter((x) => !x.ok)
        .sort((a, b) => b.share - a.share);
      if (short.length > 0) {
        const x = short[0];
        const unit = x.n.item.unit;
        const others = short.length > 1 ? ` (+${short.length - 1} item lain)` : "";
        items.push({
          id: "risk-short",
          tone: "warn",
          title: `Risiko ${x.n.item.name.toLowerCase()} kurang untuk ${inlineDay(dayLabel)}${others}`,
          detail: `Kalau ramai, butuh ±${formatQuantity(roundFor(x.upper, unit), unit)}; rencana cukup ±${formatQuantity(roundFor(x.available, unit, true), unit)}. Siapkan cadangan ±${formatQuantity(roundFor(x.lack, unit), unit)}.`,
          href: "/bahan",
          linkLabel: "Lihat bahan",
        });
      } else {
        items.push({
          id: "risk-safe",
          tone: "good",
          title: `Stok aman untuk ${inlineDay(dayLabel)}`,
          detail: "Rencana beli sudah menutup kemungkinan ramai.",
        });
      }
    }
  }

  // ── Food waste tinggi → risiko kelebihan stok ──
  const topWaste = s.stats.waste.items.find((w) => w.ratePct !== null);
  if (topWaste && topWaste.ratePct !== null && topWaste.ratePct >= WASTE_HIGH_PCT) {
    items.push({
      id: "waste",
      tone: "warn",
      title: `${topWaste.name} terbuang ${formatPercent(topWaste.ratePct)} minggu ini`,
      detail:
        s.bufferPct > 5
          ? `Cek penyebabnya. Kalau sering tidak laku, turunkan cadangan dari ${s.bufferPct}%.`
          : "Cek penyebabnya di catatan food waste.",
      href: "/waste",
      linkLabel: "Lihat food waste",
    });
  }

  // ── Selisih stok tidak tercatat ──
  const untracked = s.stats.stockCheck
    .filter((c) => c.untracked > 0 && isNotableDiff(c))
    .sort((a, b) => b.untracked / Math.max(b.used, 1) - a.untracked / Math.max(a.used, 1));
  if (untracked.length > 0) {
    const c = untracked[0];
    const others = untracked.length > 1 ? ` (+${untracked.length - 1} item lain)` : "";
    items.push({
      id: "untracked",
      tone: "warn",
      title: `${formatQuantity(roundFor(c.untracked, c.unit), c.unit)} ${c.name.toLowerCase()} tidak tercatat${others}`,
      detail: "Dalam 7 hari. Pastikan yang rusak atau dipakai sendiri ikut dicatat.",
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

  // ── Item dipantau yang stoknya masih cukup → tidak perlu dibeli ──
  const tracked = new Set(s.leftovers.map((l) => l.ingredientId));
  const covered = s.needs.focus.filter((n) => tracked.has(n.item.id) && n.buyQty === 0);
  if (focus && covered.length > 0) {
    const names = covered.map((n) => n.item.name);
    items.push({
      id: "covered",
      tone: "good",
      title: `Tidak perlu beli: ${names.slice(0, 2).join(", ")}${names.length > 2 ? ` +${names.length - 2}` : ""}`,
      detail: `Stok yang ada masih cukup untuk ${inlineDay(dayLabel)}.`,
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

  // ── Pengingat stok opname: perkiraan stok bisa melenceng pelan-pelan tanpa hitungan berkala (D-42) ──
  const dueBefore = addDays(s.today, -SO_REMINDER_DAYS);
  const due = s.leftovers.filter((l) => l.date === null || l.date < dueBefore);
  if (due.length > 0) {
    const names = due.map((l) => l.name);
    items.push({
      id: "so-due",
      tone: "info",
      title: "Waktunya stok opname",
      detail: `${names.slice(0, 2).join(", ")}${names.length > 2 ? ` +${names.length - 2} item` : ""} belum dihitung lebih dari ${SO_REMINDER_DAYS} hari.`,
      href: "/bahan#stok-title",
      linkLabel: "Hitung stok",
    });
  }

  return items.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)).slice(0, MAX_ADVICE);
}
