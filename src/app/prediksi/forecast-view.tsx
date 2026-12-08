"use client";

import { useState } from "react";
import { AccuracyBadge } from "@/components/dashboard/accuracy-badge";
import { accuracyOf } from "@/lib/dashboard";
import { Panel, PanelTitle } from "@/components/ui/panel";
import { cn } from "@/lib/cn";
import { formatDayMonth, relativeDayLabel } from "@/lib/date";
import { formatNumber, formatPercent } from "@/lib/format";

type Point = { date: string; predicted: number; lower: number | null; upper: number | null };

export type ForecastOption = {
  id: string;
  name: string;
  points: Point[];
  modelText: string;
  isRidge?: boolean;
  /** WAPE backtest (%); null jika belum bisa diuji. */
  errorPct: number | null;
  /** WAPE rata-rata 7 hari sebagai pembanding. */
  baselineErrorPct: number | null;
  /** Faktor menonjol yang dipelajari Ridge (sudah difilter & diurutkan). */
  factors: { label: string; effect: number; perMonth: boolean }[];
  /** Ridge melaporkan faktor (hasil sesudah D-33). */
  hasFactors?: boolean;
  dataDays: number;
  /** Rata-rata porsi terjual per hari (7 hari terakhir) untuk menerjemahkan error % ke porsi. */
  avgDaily: number;
  warnings: string[];
};

const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${formatNumber(Math.abs(v), 0, 1)}`;

export function ForecastView({ options, today }: { options: ForecastOption[]; today: string }) {
  const [selected, setSelected] = useState(options[0].id);
  const current = options.find((o) => o.id === selected) ?? options[0];
  // Skala bar dari sekitar nilai terendah sampai tertinggi, supaya kisaran terlihat jelas.
  const highs = current.points.map((p) => p.upper ?? p.predicted);
  const lows = current.points.map((p) => p.lower ?? p.predicted);
  const max = Math.max(1, ...highs) * 1.05;
  const min = Math.max(0, Math.min(...(lows.length ? lows : [0])) * 0.85);
  const span = Math.max(max - min, 1);
  const pos = (v: number) => ((v - min) / span) * 100;
  const decimals = current.points.some((p) => p.predicted < 10) ? 1 : 0;
  // Meleset rata-rata dalam porsi/hari; gabungan semua kategori tetap dinilai dari % (bukan porsi).
  const porsi =
    current.errorPct !== null && current.avgDaily > 0 ? (current.errorPct / 100) * current.avgDaily : null;

  return (
    <div className="space-y-5">
      <div
        role="radiogroup"
        aria-label="Pilih kategori"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0"
      >
        {options.map((o) => {
          const active = o.id === selected;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setSelected(o.id)}
              className={cn(
                "min-h-10 shrink-0 rounded-full px-4 text-[14px] font-semibold ring-1 transition-colors",
                active
                  ? "bg-linear-to-br from-brand-500 to-brand-700 text-white ring-transparent"
                  : "bg-white/60 text-ink-soft ring-line hover:bg-white/80",
              )}
            >
              {o.name}
            </button>
          );
        })}
      </div>

      <Panel aria-label={`Prediksi ${current.name}`} className="px-0 py-1 sm:px-0 sm:py-1">
        {current.points.length === 0 ? (
          <p className="px-4 py-4 text-[15px] text-ink-soft sm:px-5">
            Belum ada prediksi untuk hari ini dan seterusnya. Tekan Hitung ulang dari data terbaru.
          </p>
        ) : (
          <ul className="divide-y divide-line/70">
            {current.points.map((p) => (
              <li key={p.date} className="flex items-center gap-4 px-4 py-3.5 sm:px-5">
                <div className="w-24 shrink-0">
                  <p className="text-[16px] font-semibold">{relativeDayLabel(p.date, today)}</p>
                  <p className="text-[13px] text-ink-soft">{formatDayMonth(p.date)}</p>
                </div>
                <div className="relative h-2 flex-1 rounded-full bg-ink/[.06]" aria-hidden="true">
                  {p.lower !== null && p.upper !== null ? (
                    <span
                      className="absolute inset-y-0 rounded-full bg-brand-200"
                      style={{ left: `${pos(p.lower)}%`, right: `${100 - pos(p.upper)}%` }}
                    />
                  ) : null}
                  <span
                    className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-brand-600 shadow"
                    style={{ left: `${pos(p.predicted)}%` }}
                  />
                </div>
                <div className="w-24 shrink-0 text-right">
                  <p className="text-[20px] font-bold tabular-nums">
                    {formatNumber(p.predicted, 0, decimals)}
                    <span className="ml-1 text-[13px] font-normal text-ink-soft">porsi</span>
                  </p>
                  {p.lower !== null && p.upper !== null ? (
                    <p className="text-[12px] text-ink-soft tabular-nums">
                      {formatNumber(p.lower, 0, decimals)}–{formatNumber(p.upper, 0, decimals)}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel aria-labelledby="method-title">
        <PanelTitle id="method-title">Seberapa bisa dipercaya</PanelTitle>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <AccuracyBadge pct={current.errorPct} porsiPerDay={porsi} />
          {porsi !== null ? (
            <span className="text-[14px] text-ink-soft tabular-nums">
              {accuracyOf(current.errorPct, porsi)?.byPorsi
                ? `= ${formatPercent(current.errorPct ?? 0)} dari ±${formatNumber(current.avgDaily, 0, 1)} porsi/hari`
                : `≈ ±${formatNumber(porsi, 0, 1)} porsi/hari`}
            </span>
          ) : null}
        </div>
        <p className="mt-2 max-w-prose text-[14px] leading-snug text-ink-soft">
          {current.id === "semua"
            ? "Gabungan semua kategori dari uji 14 hari terakhir. Meleset kecil di tiap kategori sebagian saling menutup."
            : current.errorPct === null
              ? "Akurasi diuji setelah ada 14 hari data."
              : current.isRidge && current.baselineErrorPct !== null
                ? current.errorPct < current.baselineErrorPct - 0.5
                  ? `Lebih tepat dari cara biasa (rata-rata 7 hari meleset ${formatPercent(current.baselineErrorPct)}).`
                  : `Setara cara biasa (rata-rata 7 hari meleset ${formatPercent(current.baselineErrorPct)}).`
                : "Diuji ke 14 hari terakhir."}
          {accuracyOf(current.errorPct, porsi)?.byPorsi
            ? " Kategori kecil dinilai dari porsi: meleset sedikit porsi sudah terlihat besar persennya."
            : ""}
        </p>
        {current.warnings.length > 0 ? (
          <ul className="mt-3 space-y-1 text-[13px] font-medium text-kriuk-700">
            {current.warnings.map((w) => (
              <li key={w}>• {w}</li>
            ))}
          </ul>
        ) : null}

        {/* Detail untuk yang penasaran (juri, dosen, pemilik): disembunyikan supaya halaman tidak penuh angka. */}
        <details className="group mt-4 rounded-row bg-white/45 ring-1 ring-line/60">
          <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 text-[14px] font-semibold text-brand-700">
            Cara angka ini dihitung
            <span aria-hidden="true" className="transition-transform group-open:rotate-45">
              +
            </span>
          </summary>
          <div className="px-3 pb-3">
            <p className="mt-1 max-w-prose text-[14px] leading-relaxed text-ink-soft">
              Model utama: <strong>Ridge regression</strong> (machine learning). Untuk tiap kategori, model belajar dari
              riwayat penjualan seberapa besar pengaruh hari dalam minggu, awal bulan, penanda hari (gajian, libur,
              ramai), penjualan minggu lalu, dan tren, lalu diuji ke 14 hari terakhir dan dibandingkan dengan cara biasa
              (rata-rata 7 hari). Data belum 28 hari: rata-rata 7 hari; belum 7 hari: perkiraan pemilik dicampur data.
              Kisaran: saat diuji, kira-kira 8 dari 10 hari angka aslinya jatuh di rentang ini. Batas label: meleset ≤
              15% akurat, ≤ 30% cukup akurat; kategori kecil boleh dinilai dari porsi (≤ 1 porsi/hari akurat, ≤ 3 cukup).
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="col-span-2 rounded-row bg-white/55 p-3 sm:col-span-1">
                <dt className="text-[13px] text-ink-soft">Model yang dipakai</dt>
                <dd className="mt-1 text-[16px] font-bold leading-snug">{current.modelText}</dd>
              </div>
              <div className="rounded-row bg-white/55 p-3">
                <dt className="text-[13px] text-ink-soft">Error rata-rata (uji 14 hari)</dt>
                <dd className="mt-1 text-[22px] font-bold tabular-nums">
                  {current.errorPct === null ? "Belum ada" : formatPercent(current.errorPct)}
                </dd>
              </div>
              <div className="rounded-row bg-white/55 p-3">
                <dt className="text-[13px] text-ink-soft">Data yang dipakai</dt>
                <dd className="mt-1 text-[22px] font-bold tabular-nums">
                  {formatNumber(current.dataDays)}
                  <span className="ml-1 text-[14px] font-medium text-ink-soft">hari</span>
                </dd>
              </div>
            </dl>
            {current.isRidge && current.hasFactors ? (
              <div className="mt-4">
                <h3 className="text-[15px] font-semibold">Faktor yang dipelajari</h3>
                {current.factors.length > 0 ? (
                  <ul className="mt-2 divide-y divide-line/70 rounded-row bg-white/55">
                    {current.factors.map((f) => (
                      <li key={f.label} className="flex items-center justify-between gap-3 px-3 py-2 text-[14px]">
                        <span>{f.label}</span>
                        <span
                          className={cn(
                            "font-semibold tabular-nums",
                            f.effect > 0 ? "text-daun-600" : "text-sambal-700",
                          )}
                        >
                          {signed(f.effect)} porsi{f.perMonth ? "/bulan" : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-[14px] text-ink-soft">
                    Belum ada faktor yang menonjol; prediksi terutama mengikuti pola penjualan minggu lalu.
                  </p>
                )}
                <p className="mt-2 text-[12px] leading-relaxed text-ink-soft">
                  Perkiraan pengaruh menurut model, di luar pola penjualan minggu lalu. Hanya faktor yang cukup besar
                  yang ditampilkan; makin banyak data asli, makin bisa dipercaya.
                </p>
              </div>
            ) : null}
          </div>
        </details>
      </Panel>
    </div>
  );
}
