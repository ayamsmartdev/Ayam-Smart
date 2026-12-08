"use client";

import { useRef, useState } from "react";
import { cn } from "@/lib/cn";

export type WasteChartDay = {
  date: string;
  /** "Sen, 7 Des" */
  label: string;
  count: number;
  /** Isi catatan singkat: "Ayam dada 1 potong". */
  lines: string[];
  recent: boolean;
};

/**
 * Grafik jumlah catatan food waste per hari. Batang bisa dipencet (HP) atau disorot (desktop) untuk melihat
 * tanggal dan isi catatannya, seperti tooltip grafik Beranda. Tanpa library grafik (ringan).
 */
export function WasteChart({ days }: { days: WasteChartDay[] }) {
  const [active, setActive] = useState<number | null>(null);
  // Mouse: sorot = tampil, klik tidak menutup. Sentuh (HP): pencet = tampil, pencet lagi = tutup.
  const pointer = useRef<string>("mouse");
  const peak = Math.max(1, ...days.map((d) => d.count));
  const sel = active === null ? null : days[active];
  // Gelembung info tetap di dalam grafik: di tepi kiri/kanan ditambatkan ke sisi, selain itu di tengah batang.
  const pos = active === null ? 0 : ((active + 0.5) / days.length) * 100;
  const anchor = pos < 25 ? "left" : pos > 75 ? "right" : "center";

  return (
    <div
      className="relative mt-5"
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setActive(null);
      }}
    >
      {sel ? (
        <div
          role="status"
          className={cn(
            "pointer-events-none absolute bg-white shadow-lg ring-1 ring-line/70 bottom-[calc(100%+6px)] z-10 w-max max-w-[15rem] rounded-row px-3 py-2 text-[13px]",
            anchor === "center" && "-translate-x-1/2",
            anchor === "right" && "-translate-x-full",
          )}
          style={{ left: anchor === "left" ? 0 : anchor === "right" ? "100%" : `${pos}%` }}
        >
          <p className="font-semibold">{sel.label}</p>
          {sel.count === 0 ? (
            <p className="text-ink-soft">Tidak ada catatan</p>
          ) : (
            <>
              <p className="text-ink-soft">{sel.count} catatan</p>
              {sel.lines.slice(0, 4).map((l, i) => (
                <p key={i} className="truncate">
                  {l}
                </p>
              ))}
              {sel.lines.length > 4 ? <p className="text-ink-soft">+{sel.lines.length - 4} lainnya</p> : null}
            </>
          )}
        </div>
      ) : null}
      <div className="flex h-28 items-end gap-1">
        {days.map((d, i) => (
          <button
            key={d.date}
            type="button"
            aria-label={`${d.label}: ${d.count} catatan`}
            aria-pressed={active === i}
            onPointerDown={(e) => {
              pointer.current = e.pointerType;
            }}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") setActive(i);
            }}
            onClick={() => setActive(pointer.current === "mouse" ? i : active === i ? null : i)}
            className="flex h-full flex-1 flex-col justify-end rounded-t-md focus-visible:outline-2 focus-visible:outline-brand-300"
          >
            <span
              className={cn(
                "block rounded-t-md transition-opacity",
                d.count === 0 ? "bg-ink/[.06]" : d.recent ? "bg-sambal-500/80" : "bg-sambal-500/30",
                active !== null && active !== i && "opacity-50",
              )}
              style={{ height: d.count > 0 ? `${Math.max(8, (d.count / peak) * 100)}%` : "4px" }}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
