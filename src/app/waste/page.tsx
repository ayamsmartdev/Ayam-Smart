import { DatabaseDown } from "@/components/dataset/database-down";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { DATASET } from "@/lib/data/rekap";
import { getRecipes } from "@/lib/data/recipes";
import { getWasteOptions, getWasteRows, wasteWindow } from "@/lib/data/waste";
import { addDays, formatDayMonth, formatDayShort, todayWIB } from "@/lib/date";
import { formatNumber, formatPercent, formatQuantity } from "@/lib/format";
import { perPortionFor, usedByRecap, wasteUnitsByDate } from "@/lib/inventory";
import { getSupabase } from "@/lib/supabase-server";
import { isWholeUnit } from "@/lib/units";
import { type WasteChartDay, WasteChart } from "./waste-chart";
import { WasteManager } from "./waste-manager";

// Membaca database & dilindungi PIN → selalu dirender saat dibuka (D-19).
export const dynamic = "force-dynamic";

const CHART_DAYS = 14;
const RANGE_MAX_DAYS = 365;

/** Rentang riwayat pilihan pengguna (`?dari=&sampai=`), maks. 1 tahun ke belakang; null jika tidak valid / tidak ada. */
function parseRange(dari: unknown, sampai: unknown, today: string): { from: string; to: string } | null {
  const ok = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && addDays(v, 0) === v;
  if (!ok(dari) || !ok(sampai) || dari > sampai || sampai > today || dari < addDays(today, -RANGE_MAX_DAYS)) return null;
  return { from: dari, to: sampai };
}

async function load(today: string, range: { from: string; to: string } | null) {
  const { from, to } = wasteWindow(today);
  // Resep & penjualan 7 hari tidak bergantung pada daftar item → mulai sekarang, bersamaan.
  // Promise.resolve menjalankan query Supabase saat itu juga (query builder baru jalan saat di-then).
  const recipesP = getRecipes();
  const salesP = Promise.resolve(
    getSupabase()
      .from("daily_sales")
      .select("sale_date, menu_id, qty")
      .eq("dataset", DATASET)
      .gte("sale_date", addDays(today, -6))
      .lte("sale_date", today)
      .limit(1000),
  );
  // Ditangani di `await` di bawah; mencegah peringatan "unhandled rejection" bila query lain gagal duluan.
  recipesP.catch(() => {});
  salesP.catch(() => {});
  const options = await getWasteOptions();
  const [rows, rangeRows, recipes, sales] = await Promise.all([
    getWasteRows(DATASET, from, to, options),
    // Rentang yang masih di dalam 30 hari cukup disaring dari data di atas; selain itu dibaca terpisah.
    range && range.from < from ? getWasteRows(DATASET, range.from, range.to, options) : Promise.resolve(null),
    recipesP,
    salesP,
  ]);
  if (sales.error) throw sales.error;
  // Per item bahan (semua satuan): catatan bahan + porsi kategori × resep, tingkat = terbuang ÷ (terpakai + terbuang).
  const from7 = addDays(today, -6);
  const facts7 = rows.filter((r) => r.date >= from7);
  const salesBy = new Map<string, Record<string, number>>();
  for (const r of sales.data ?? []) {
    const d = r.sale_date as string;
    (salesBy.get(d) ?? salesBy.set(d, {}).get(d)!)[r.menu_id as string] = Number(r.qty);
  }
  const items = options.bahan
    .map((b) => {
      const perPortion = perPortionFor(recipes, b.id);
      const qty = [...wasteUnitsByDate(facts7, b.id, perPortion).values()].reduce((a, v) => a + v, 0);
      const used = [...salesBy.values()].reduce((a, day) => a + usedByRecap(day, perPortion), 0);
      return { id: b.id, name: b.name, unit: b.unit, qty, ratePct: used > 0 && qty > 0 ? (qty / (used + qty)) * 100 : null };
    })
    .filter((i) => i.qty > 0)
    .sort((a, b) => (b.ratePct ?? -1) - (a.ratePct ?? -1) || b.qty - a.qty);
  const summary = { records7: facts7.length, items };
  const history = range ? (rangeRows ?? rows.filter((r) => r.date >= range.from && r.date <= range.to)) : null;
  return { options, rows, summary, from, history };
}

export default async function WastePage({ searchParams }: PageProps<"/waste">) {
  const today = todayWIB();
  const { dari, sampai } = await searchParams;
  const range = parseRange(dari, sampai, today);
  const header = (
    <PageHeader
      title="Food waste"
      subtitle="Catat yang terbuang supaya persiapan makin pas"
    />
  );
  let data;
  try {
    data = await load(today, range);
  } catch {
    return (
      <>
        {header}
        <DatabaseDown what="Food waste" />
      </>
    );
  }
  const { options, rows, summary, from, history } = data;
  const slim = (list: typeof rows) =>
    list.map(({ id, date, kind, itemId, itemName, unit, qty, reason, note }) => ({
      id,
      date,
      kind,
      itemId,
      itemName,
      unit,
      qty,
      reason,
      note,
    }));
  const from7 = addDays(today, -6);
  const q = (v: number, unit: string) =>
    formatQuantity(isWholeUnit(unit) ? Math.round(v * 10) / 10 : Math.round(v), unit);
  const chartDays: WasteChartDay[] = Array.from({ length: CHART_DAYS }, (_, i) => {
    const date = addDays(today, i - CHART_DAYS + 1);
    const dayRows = rows.filter((r) => r.date === date);
    return {
      date,
      label: formatDayShort(date),
      count: dayRows.length,
      lines: dayRows.map((r) => `${r.itemName} ${formatQuantity(r.qty, r.unit)}`),
      recent: date >= from7,
    };
  });

  return (
    <>
      {header}
      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-5">
          <Panel aria-label="Ringkasan waste 7 hari">
            <p className="text-[15px] text-ink-soft">
              7 hari terakhir ({formatDayMonth(from7)}–{formatDayMonth(today)})
            </p>
            <p className="mt-1 text-[17px] font-semibold leading-snug">
              <span className="text-[40px] font-extrabold tabular-nums text-sambal-700">
                {formatNumber(summary.records7)}
              </span>{" "}
              catatan food waste
            </p>
            {summary.items.length > 0 ? (
              <ul className="mt-3 space-y-1.5">
                {summary.items.slice(0, 3).map((i) => (
                  <li key={i.id} className="flex items-baseline justify-between gap-3 text-[14px]">
                    <span className="min-w-0 truncate">{i.name}</span>
                    <span className="shrink-0 tabular-nums">
                      <span className="font-semibold">{q(i.qty, i.unit)}</span>
                      {i.ratePct !== null ? (
                        <span className="ml-1.5 text-ink-soft">{formatPercent(i.ratePct)} terbuang</span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-[14px] text-ink-soft">Tidak ada yang terbuang dalam 7 hari.</p>
            )}

            <WasteChart days={chartDays} />
            <div className="mt-1.5 flex justify-between text-[12px] text-ink-soft">
              <span>{formatDayMonth(chartDays[0].date)}</span>
              <span>Hari ini</span>
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-ink-soft">
              Jumlah catatan per hari, {CHART_DAYS} hari; batang pucat = sebelum 7 hari terakhir. Pencet batang untuk melihat
              isinya. Terbuang per bahan = catatan bahan + porsi menu × resep.
            </p>
          </Panel>
        </div>

        <div className="space-y-5">
          <WasteManager
            menus={options.menus}
            bahan={options.bahan}
            rows={slim(rows)}
            range={range && history ? { ...range, rows: slim(history) } : null}
            today={today}
            minDate={from}
          />
        </div>
      </div>
    </>
  );
}
