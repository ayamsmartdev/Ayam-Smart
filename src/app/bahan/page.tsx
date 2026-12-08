import { DatabaseDown } from "@/components/dataset/database-down";
import { ForecastNotice } from "@/components/dataset/forecast-notice";
import { RecalculateButton } from "@/components/dataset/recalculate-button";
import { LinkButton } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { loadDashboardPage } from "@/lib/data/dashboard";
import { DATASET, getRekap, parseRekapDate } from "@/lib/data/rekap";
import { getStockDay, getStockItems } from "@/lib/data/stock";
import { getWasteFacts } from "@/lib/data/waste";
import { formatDayLong, formatDayMonth, relativeDayLabel, todayWIB } from "@/lib/date";
import { wasteUnitsByDate } from "@/lib/inventory";
import { isPinVerified } from "@/lib/pin";
import { NeedsView } from "./needs-view";
import { StockSection } from "./stock-section";

// Membaca database → selalu dirender saat dibuka (D-19).
export const dynamic = "force-dynamic";

/** Data kartu stok (dataset aktif, D-37); null jika database tidak terjangkau. */
async function loadStock(date: string) {
  try {
    const [items, rekap, day, waste] = await Promise.all([
      getStockItems(date),
      getRekap(date),
      getStockDay(date),
      getWasteFacts(DATASET, date, date),
    ]);
    const wasteByItem = Object.fromEntries(
      items.map((i) => [i.id, wasteUnitsByDate(waste, i.id, i.perPortion).get(date) ?? 0]),
    );
    // Kolom khusus server tidak dikirim ke komponen browser.
    const cardItems = items.map((i) => ({
      id: i.id,
      name: i.name,
      unit: i.unit,
      kind: i.kind,
      purchaseUnit: i.purchaseUnit,
      unitsPerPurchase: i.unitsPerPurchase,
      contentVaries: i.contentVaries,
      trackStock: i.trackStock,
      perPortion: i.perPortion,
      conversion: i.conversion,
    }));
    return { items: cardItems, rekap, day, wasteByItem };
  } catch {
    return null;
  }
}

export default async function BahanPage({ searchParams }: PageProps<"/bahan">) {
  const today = todayWIB();
  const { tanggal } = await searchParams;
  const stockDate = parseRekapDate(tanggal, today) ?? today;
  const pinOk = await isPinVerified();
  const [page, stock] = await Promise.all([loadDashboardPage(today), pinOk ? loadStock(stockDate) : Promise.resolve(null)]);
  const header = <PageHeader title="Bahan" subtitle="Rekomendasi beli dan catatan stok" />;
  if (!page) {
    return (
      <>
        {header}
        <DatabaseDown what="Halaman bahan" />
      </>
    );
  }
  const { snapshot: s } = page;
  const hasNeeds = s.focusDate !== null && s.needs.focus.length > 0;

  return (
    <>
      {header}
      <div className="space-y-8">
        <div>
          <div className="mb-3 flex items-center justify-between gap-3 px-1">
            <h2 className="text-[17px] font-semibold tracking-tight">Rekomendasi beli</h2>
            <a href="#stok-title" className="shrink-0 text-[14px] font-semibold text-brand-700">
              Catat stok ↓
            </a>
          </div>
          {hasNeeds ? (
            <div className="space-y-4">
              <NeedsView
                focus={s.needs.focus}
                week={s.needs.week}
                bufferPct={s.bufferPct}
                focusLabel={`${relativeDayLabel(s.focusDate!, today)}, ${formatDayLong(s.focusDate!)}`}
                focusShort={relativeDayLabel(s.focusDate!, today)}
                weekLabel={
                  s.needs.weekRange
                    ? `${formatDayMonth(s.needs.weekRange[0])}–${formatDayMonth(s.needs.weekRange[1])}`
                    : "7 hari ke depan"
                }
                stock={s.leftovers.map((l) => ({ ...l, dateLabel: formatDayMonth(l.date) }))}
              />
              <ForecastNotice s={s} />
            </div>
          ) : (
            <Panel>
              <p className="text-[16px] font-semibold">
                {s.lastDataDate === null ? "Belum ada data penjualan" : "Rekomendasi belum bisa dihitung"}
              </p>
              <p className="mt-1 max-w-prose text-[15px] text-ink-soft">
                {s.lastDataDate === null
                  ? "Rekomendasi bahan muncul setelah ada rekap penjualan dan prediksi."
                  : "Belum ada prediksi untuk hari ini dan seterusnya, atau resep kategori belum diisi. Hitung prediksi dari data terbaru."}
              </p>
              {s.lastDataDate !== null ? (
                <div className="mt-4 space-y-3">
                  <RecalculateButton returnTo="/bahan" label="Hitung prediksi" />
                  <ForecastNotice s={s} />
                </div>
              ) : null}
            </Panel>
          )}
        </div>

        {!pinOk ? (
          <Panel aria-labelledby="stok-title">
            <h2 id="stok-title" className="text-[17px] font-semibold tracking-tight">
              Catat stok
            </h2>
            <p className="mt-1 max-w-prose text-[15px] text-ink-soft">
              Belanja dan sisa stok dicatat di sini. Masukkan PIN untuk mengisi.
            </p>
            <LinkButton href="/pin?next=/bahan" className="mt-4">
              Masukkan PIN
            </LinkButton>
          </Panel>
        ) : !stock ? (
          <DatabaseDown what="Catatan stok" />
        ) : stock.items.length === 0 ? (
          <Panel aria-labelledby="stok-title">
            <h2 id="stok-title" className="text-[17px] font-semibold tracking-tight">
              Catat stok
            </h2>
            <p className="mt-1 max-w-prose text-[15px] text-ink-soft">
              Belum ada item yang dipantau. Aktifkan &quot;Pantau stok&quot; di Menu &amp; resep → Bahan &amp; perlengkapan.
            </p>
            <LinkButton href="/pengaturan" variant="secondary" className="mt-4">
              Buka Menu &amp; resep
            </LinkButton>
          </Panel>
        ) : (
          <StockSection
            key={stockDate}
            items={stock.items}
            date={stockDate}
            today={today}
            entries={stock.day.entries}
            previousLeftover={stock.day.previousLeftover}
            qtyByMenu={stock.rekap.qtyByMenu}
            closed={stock.rekap.closed}
            stockSavedAt={stock.day.savedAt}
            wasteByItem={stock.wasteByItem}
            estimates={
              stockDate === today
                ? Object.fromEntries(
                    s.leftovers.map((l) => [l.ingredientId, { qty: l.qty, dateLabel: formatDayMonth(l.date), estimated: l.estimated }]),
                  )
                : undefined
            }
          />
        )}
      </div>
    </>
  );
}
