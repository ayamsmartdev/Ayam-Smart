"use client";

import dynamic from "next/dynamic";
import type { ChartPoint } from "@/lib/dashboard";

/**
 * SalesChart (Recharts, ±360 KB) dimuat setelah halaman tampil, supaya Beranda cepat bisa dipakai.
 * Recharts memang tidak menggambar di server (ResponsiveContainer butuh ukuran layar), jadi tidak ada
 * yang hilang dari HTML awal. Placeholder setinggi grafik asli → tata letak tidak bergeser.
 */
const SalesChart = dynamic(() => import("./sales-chart").then((m) => m.SalesChart), {
  ssr: false,
  loading: () => (
    <div
      aria-hidden="true"
      className="h-[288px] w-full animate-pulse rounded-row bg-ink/[.04] landscape:max-lg:h-[240px] sm:h-[336px]"
    />
  ),
});

export function SalesChartLazy(props: { data: ChartPoint[]; showBand?: boolean }) {
  return <SalesChart {...props} />;
}
