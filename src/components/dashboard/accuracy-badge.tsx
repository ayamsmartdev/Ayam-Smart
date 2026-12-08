import { cn } from "@/lib/cn";
import { ACCURACY_LABEL, accuracyOf } from "@/lib/dashboard";
import { formatNumber } from "@/lib/format";

const dot = {
  akurat: "bg-daun-600",
  cukup: "bg-kriuk-500",
  kurang: "bg-sambal-500",
} as const;
const box = {
  akurat: "bg-daun-50 text-daun-600 ring-daun-50",
  cukup: "bg-kriuk-50 text-kriuk-700 ring-kriuk-100",
  kurang: "bg-sambal-50 text-sambal-700 ring-sambal-50",
} as const;

/**
 * Tanda kepercayaan prediksi (paket C): label + "meleset ±X%" (atau "±X porsi/hari" bila kategori kecil dinilai
 * dari porsi); detail angka ada di halaman Prediksi.
 */
export function AccuracyBadge({
  pct,
  porsiPerDay,
  className,
}: {
  pct: number | null;
  porsiPerDay?: number | null;
  className?: string;
}) {
  const acc = accuracyOf(pct, porsiPerDay);
  if (acc === null || pct === null) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full bg-white/70 px-2.5 py-1 text-[13px] font-semibold text-ink-soft ring-1 ring-line",
          className,
        )}
      >
        Akurasi belum diuji
      </span>
    );
  }
  const { level, byPorsi } = acc;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-semibold ring-1",
        box[level],
        className,
      )}
    >
      <span aria-hidden="true" className={cn("size-2 rounded-full", dot[level])} />
      {ACCURACY_LABEL[level]}
      <span className="font-medium opacity-80">
        · meleset ±{byPorsi && porsiPerDay != null ? `${formatNumber(porsiPerDay, 0, 1)} porsi/hari` : `${formatNumber(pct, 0, 0)}%`}
      </span>
    </span>
  );
}
