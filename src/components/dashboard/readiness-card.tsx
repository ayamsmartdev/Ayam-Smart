import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/cn";
import { READY_STEPS } from "@/lib/dashboard";

const STEPS = [
  { day: 1, label: "Mulai", note: "perkiraan pemilik" },
  { day: READY_STEPS.own, label: `Hari ${READY_STEPS.own}`, note: "data sendiri" },
  { day: READY_STEPS.tested, label: `Hari ${READY_STEPS.tested}`, note: "akurasi diuji" },
  { day: READY_STEPS.ml, label: `Hari ${READY_STEPS.ml}`, note: "machine learning" },
];

function status(days: number, withEstimate: boolean): string {
  if (days === 0) {
    return withEstimate
      ? `Prediksi memakai perkiraan pemilik. Isi rekap setiap hari; mulai hari ke-${READY_STEPS.own} memakai data sendiri.`
      : "Isi perkiraan porsi per hari di Menu & resep supaya daftar belanja langsung muncul.";
  }
  if (days < READY_STEPS.own) {
    return withEstimate
      ? `Perkiraan pemilik dicampur ${days} hari data nyata. Mulai hari ke-${READY_STEPS.own} memakai data sendiri.`
      : `Data masih sedikit; prediksi memakai rata-rata sederhana sampai hari ke-${READY_STEPS.own}.`;
  }
  if (days < READY_STEPS.tested) return `Prediksi dari rata-rata data sendiri. Akurasi diuji mulai hari ke-${READY_STEPS.tested}.`;
  if (days < READY_STEPS.ml) {
    return `Akurasi sudah diuji. Machine learning aktif ${READY_STEPS.ml - days} hari lagi.`;
  }
  return "Data cukup: machine learning aktif (pola hari, gajian, libur).";
}

/**
 * Kesiapan data untuk pengguna baru (D-44): progres 0–28 hari dengan tahapan yang sama dengan model forecast.
 * Komponen server, tanpa JavaScript di browser.
 */
export function ReadinessCard({
  days,
  withEstimate,
  compact = false,
}: {
  days: number;
  withEstimate: boolean;
  compact?: boolean;
}) {
  const pct = Math.min(days / READY_STEPS.ml, 1) * 100;
  const needsEstimate = days === 0 && !withEstimate;
  return (
    <Panel aria-labelledby="ready-title">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="ready-title" className="text-[16px] font-semibold tracking-tight">
          Kesiapan data
        </h2>
        <p className="text-[14px] tabular-nums text-ink-soft">
          <span className="text-[17px] font-bold text-ink">{Math.min(days, READY_STEPS.ml)}</span> / {READY_STEPS.ml} hari
        </p>
      </div>
      <div className="relative mt-3 h-2.5 rounded-full bg-ink/[.07]" role="img" aria-label={`${days} dari ${READY_STEPS.ml} hari data`}>
        <div className="h-full rounded-full bg-linear-to-r from-brand-500 to-daun-600" style={{ width: `${pct}%` }} />
        {[READY_STEPS.own, READY_STEPS.tested].map((d) => (
          <span
            key={d}
            className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-2 ring-ink/15"
            style={{ left: `${(d / READY_STEPS.ml) * 100}%` }}
          />
        ))}
      </div>
      {!compact ? (
        <ol className="relative mt-1.5 h-5 text-[11px] leading-tight sm:h-9 sm:text-[12px]">
          {STEPS.map((st, i) => {
            const reached = days >= st.day || (i === 0 && (days > 0 || withEstimate));
            const left = i === 0 ? 0 : (st.day / READY_STEPS.ml) * 100;
            return (
              <li
                key={st.label}
                className={cn(
                  "absolute top-0 whitespace-nowrap",
                  i === 0 ? "text-left" : i === STEPS.length - 1 ? "-translate-x-full text-right" : "-translate-x-1/2 text-center",
                )}
                style={{ left: `${left}%` }}
              >
                <span className={cn("block font-semibold", reached ? "text-daun-600" : "text-ink-soft")}>{st.label}</span>
                {/* Keterangan tahap hanya di layar lebar; di HP cukup hari (kalimat status di bawah menjelaskan). */}
                <span className="hidden text-ink-soft sm:inline">{st.note}</span>
              </li>
            );
          })}
        </ol>
      ) : null}
      <p className="mt-3 text-[14px] leading-snug">{status(days, withEstimate)}</p>
      {needsEstimate ? (
        <Link href="/pengaturan" className="mt-2 inline-block text-[14px] font-semibold text-brand-700 hover:underline">
          Isi perkiraan porsi →
        </Link>
      ) : null}
    </Panel>
  );
}
