import { SalesChartLazy } from "@/components/charts/sales-chart-lazy";
import { AdvicePanel } from "@/components/dashboard/advice-panel";
import { ItemAvatar } from "@/components/dashboard/item-avatar";
import { ReadinessCard } from "@/components/dashboard/readiness-card";
import { DatabaseDown } from "@/components/dataset/database-down";
import { ForecastNotice } from "@/components/dataset/forecast-notice";
import { RecalculateButton } from "@/components/dataset/recalculate-button";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { GroupedList, ListRow } from "@/components/ui/grouped-list";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelTitle } from "@/components/ui/panel";
import { buildAdvice } from "@/lib/advice";
import { isNotableDiff, rankNeeds, READY_STEPS } from "@/lib/dashboard";
import { loadDashboardPage } from "@/lib/data/dashboard";
import { formatDayLong, formatDayMonth, relativeDayLabel, todayWIB } from "@/lib/date";
import { formatNumber, formatPercent, formatQuantity } from "@/lib/format";
import { isWholeUnit } from "@/lib/units";

/** Baris belanja yang tampil di Beranda; sisanya di halaman Bahan. */
const HERO_ROWS = 5;

// Membaca database → selalu dirender saat dibuka (D-19).
export const dynamic = "force-dynamic";

export default async function BerandaPage() {
  const today = todayWIB();
  const page = await loadDashboardPage(today);
  if (!page) {
    return (
      <>
        <PageHeader title="Beranda" subtitle={formatDayLong(today)} />
        <DatabaseDown what="Beranda" />
      </>
    );
  }
  const { snapshot: s } = page;
  // Belanja hari fokus: yang stoknya paling cepat habis dulu (D-43).
  const toBuy = rankNeeds(s.needs.focus, s.leftovers).filter((n) => n.buyQty > 0);
  const hasNeeds = s.focusDate !== null && s.needs.focus.length > 0;
  const focusRel = s.focusDate ? relativeDayLabel(s.focusDate, today) : "";
  // "Belanja untuk besok · Kamis, 10 Desember"; untuk hari lain cukup "Belanja untuk Sabtu, 12 Desember".
  const focusHeading = s.focusDate
    ? focusRel === "Besok" || focusRel === "Hari ini"
      ? `Belanja untuk ${focusRel.toLowerCase()} · ${formatDayLong(s.focusDate)}`
      : `Belanja untuk ${formatDayLong(s.focusDate)}`
    : "";
  const focusTotal = s.focusDate ? s.totalPoints.find((p) => p.date === s.focusDate)?.predicted : undefined;
  const notable = s.stats.stockCheck
    .filter(isNotableDiff)
    .sort((a, b) => Math.abs(b.untracked) / Math.max(b.used, 1) - Math.abs(a.untracked) / Math.max(a.used, 1));
  const topWaste = s.stats.waste.items[0];
  const qty = (v: number, unit: string) => formatQuantity(isWholeUnit(unit) ? Math.round(v) : Math.round(v * 100) / 100, unit);
  const change = s.stats.soldPrev7 > 0 ? ((s.stats.sold7 - s.stats.soldPrev7) / s.stats.soldPrev7) * 100 : null;
  const ranked = [...s.categories].sort((a, b) => b.last7 - a.last7);
  const top = Math.max(ranked[0]?.last7 ?? 0, 1);
  // Pengguna baru tanpa rekap: halaman penuh tetap tampil bila sudah ada prediksi dari perkiraan pemilik (D-44).
  const noData = s.lastDataDate === null && !hasNeeds;
  const showReadiness = s.readiness.days < READY_STEPS.ml;
  // Saran dihitung dari angka yang sudah dimuat di atas (tanpa query tambahan).
  const advice = buildAdvice(s);

  return (
    <>
      <PageHeader title="Beranda" subtitle={formatDayLong(today)} />

      {noData ? (
        <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          <Panel variant="hero">
            <p className="text-[17px] font-semibold">Selamat datang! Mulai dari dua langkah ini</p>
            <ol className="mt-3 max-w-prose list-decimal space-y-1.5 pl-5 text-[15px] text-ink-soft">
              <li>Isi kategori menu, resep, dan perkiraan porsi per hari di Menu &amp; resep.</li>
              <li>Isi rekap porsi terjual setiap hari. Prediksi makin tepat seiring data bertambah.</li>
            </ol>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <LinkButton href="/pengaturan">Buka Menu &amp; resep</LinkButton>
              <LinkButton href="/rekap" variant="secondary">
                Isi rekap hari ini
              </LinkButton>
            </div>
            {s.forecast === null && s.categories.length > 0 ? (
              <div className="mt-4">
                <RecalculateButton returnTo="/" label="Hitung prediksi" />
              </div>
            ) : null}
          </Panel>
          <ReadinessCard days={0} withEstimate={false} />
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          <div className="space-y-5">
            <Panel variant="hero" aria-labelledby="hero-title">
              {hasNeeds ? (
                <>
                  <p id="hero-title" className="text-[15px] font-medium text-ink-soft">
                    {focusHeading}
                  </p>
                  {toBuy.length > 0 ? (
                    <>
                      <p className="mt-2 flex items-baseline gap-2.5">
                        <span className="text-brand-gradient text-[48px] font-extrabold leading-none tracking-tight tabular-nums sm:text-[56px]">
                          {toBuy.length}
                        </span>
                        <span className="text-[18px] font-semibold sm:text-[20px]">item perlu dibeli</span>
                      </p>
                      <ul className="mt-4 divide-y divide-line/70 rounded-panel bg-white/50 ring-1 ring-line/60">
                        {toBuy.slice(0, HERO_ROWS).map((n) => (
                          <li key={n.item.id} className="flex items-center gap-3 px-3 py-2.5">
                            <ItemAvatar name={n.item.name} kind={n.item.kind} className="size-8 text-[13px]" />
                            <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{n.item.name}</span>
                            {n.low ? (
                              <Badge tone="sambal" className="shrink-0">
                                Menipis
                              </Badge>
                            ) : null}
                            <span className="shrink-0 text-[17px] font-bold tabular-nums">
                              {formatQuantity(n.buyQty, n.buyUnit)}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {toBuy.length > HERO_ROWS ? (
                        <p className="mt-2 px-1 text-[14px] text-ink-soft">+{toBuy.length - HERO_ROWS} item lainnya di halaman Bahan</p>
                      ) : null}
                    </>
                  ) : (
                    <p className="mt-3 text-[19px] font-semibold">Stok cukup, tidak perlu belanja.</p>
                  )}
                  <p className="mt-3 text-[14px] text-ink-soft">
                    Perkiraan terjual {formatNumber(Math.round(focusTotal ?? 0))} porsi · cadangan {s.bufferPct}%
                  </p>
                </>
              ) : (
                <>
                  <p id="hero-title" className="text-[17px] font-semibold">
                    {s.forecast ? "Prediksi untuk besok belum ada" : "Prediksi belum dihitung"}
                  </p>
                  <p className="mt-1 max-w-prose text-[15px] text-ink-soft">
                    {s.forecast
                      ? `Prediksi terakhir untuk ${formatDayMonth(s.forecast.startDate)}–${formatDayMonth(s.forecast.endDate)}. Hitung ulang dari data terbaru.`
                      : "Hitung prediksi dari data yang ada untuk melihat daftar belanja."}
                  </p>
                  <div className="mt-4">
                    <RecalculateButton returnTo="/" label="Hitung prediksi" />
                  </div>
                </>
              )}
              <div className="mt-4">
                <ForecastNotice s={s} />
              </div>
              {hasNeeds ? (
                <div className="mt-5 flex flex-wrap gap-2.5">
                  <LinkButton href="/bahan">Lihat semua bahan</LinkButton>
                  <LinkButton href="/prediksi" variant="secondary">
                    Detail prediksi
                  </LinkButton>
                </div>
              ) : null}
            </Panel>

            {showReadiness ? <ReadinessCard days={s.readiness.days} withEstimate={s.readiness.withEstimate} /> : null}

            <AdvicePanel items={advice} />

            <Panel aria-labelledby="chart-title">
              <PanelTitle id="chart-title" className="mb-3">
                Penjualan dan prediksi (semua kategori)
              </PanelTitle>
              <SalesChartLazy data={s.chart} showBand={false} />
            </Panel>
          </div>

          {s.lastDataDate !== null ? (
          <div className="space-y-5">
            <section aria-labelledby="stats-title">
              <h2 id="stats-title" className="mb-2 px-1 text-[15px] font-semibold text-ink-soft">
                7 hari s.d. {formatDayMonth(s.lastDataDate!)}
              </h2>
              <dl className="glass grid grid-cols-2 rounded-panel [&>div:nth-child(odd)]:border-r [&>div:nth-child(-n+2)]:border-b [&>div]:border-line/70 lg:grid-cols-1 lg:[&>div]:border-r-0 lg:[&>div:not(:last-child)]:border-b">
                {[
                  {
                    label: "Terjual",
                    value: formatNumber(s.stats.sold7),
                    note:
                      change === null ? "porsi" : `${change >= 0 ? "Naik" : "Turun"} ${formatPercent(Math.abs(change), 0)}`,
                    noteClass:
                      change === null ? "text-ink-soft" : change >= 0 ? "font-semibold text-daun-600" : "font-semibold text-sambal-700",
                    valueClass: "",
                  },
                  {
                    label: "Per hari buka",
                    value: formatNumber(s.stats.avgPerDay7),
                    note: `${s.stats.openDays7} hari buka`,
                    noteClass: "text-ink-soft",
                    valueClass: "",
                  },
                  {
                    label: "Food waste",
                    value: formatNumber(s.stats.waste.records),
                    note: topWaste
                      ? `catatan · ${topWaste.name.toLowerCase()} ${topWaste.ratePct !== null ? formatPercent(topWaste.ratePct) : qty(topWaste.qty, topWaste.unit)}`
                      : "catatan",
                    noteClass: "text-ink-soft",
                    valueClass: s.stats.waste.records > 0 ? "text-sambal-700" : "",
                  },
                  {
                    label: "Selisih stok",
                    value: s.stats.stockCheck.length === 0 ? "—" : notable.length === 0 ? "Cocok" : `${notable.length} item`,
                    note:
                      s.stats.stockCheck.length === 0
                        ? "belum ada stok opname 7 hari"
                        : notable.length === 0
                          ? `stok opname ${s.stats.stockCheck.length} item`
                          : `${notable[0].name.toLowerCase()} ${notable[0].untracked > 0 ? "kurang" : "lebih"} ${qty(Math.abs(notable[0].untracked), notable[0].unit)}`,
                    noteClass: "text-ink-soft",
                    valueClass: notable.length > 0 ? "text-kriuk-700" : s.stats.stockCheck.length > 0 ? "text-daun-600" : "",
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="px-3 py-4 sm:px-4 lg:flex lg:items-center lg:justify-between lg:gap-3 lg:py-3.5"
                  >
                    <dt className="text-[13px] text-ink-soft lg:text-[15px]">{item.label}</dt>
                    <dd className="lg:text-right">
                      <span className={`mt-1 block text-[24px] font-bold tabular-nums lg:mt-0 lg:text-[22px] ${item.valueClass}`}>
                        {item.value}
                      </span>
                      <span className={`block text-[12px] ${item.noteClass}`}>{item.note}</span>
                    </dd>
                  </div>
                ))}
              </dl>
              {notable.length > 0 ? (
                <p className="mt-2 px-1 text-[13px] leading-relaxed text-ink-soft">
                  Dari stok opname: kurang = tidak ada di rekap maupun food waste, lebih = di atas perkiraan.
                </p>
              ) : null}
            </section>

            <GroupedList title="Kategori terlaris, 7 hari" footer="Dari rekap harian warung.">
              {ranked.map(({ id, name, last7 }) => (
                <ListRow
                  key={id}
                  title={name}
                  subtitle={
                    <span className="mt-1.5 block h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-ink/[.06]">
                      <span
                        className="block h-full rounded-full bg-linear-to-r from-kriuk-500 to-kriuk-100"
                        style={{ width: `${(last7 / top) * 100}%` }}
                      />
                    </span>
                  }
                  trailing={
                    <span className="text-[16px] font-semibold tabular-nums">
                      {formatNumber(last7)}
                      <span className="ml-1 text-[13px] font-normal text-ink-soft">porsi</span>
                    </span>
                  }
                />
              ))}
            </GroupedList>
          </div>
          ) : null}
        </div>
      )}
    </>
  );
}
