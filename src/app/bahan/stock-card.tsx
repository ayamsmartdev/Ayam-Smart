"use client";

import { ItemAvatar } from "@/components/dashboard/item-avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { StockItemView } from "@/lib/data/stock";
import { formatNumber, formatQuantity } from "@/lib/format";
import { computeStockDay, type StockDay, type StockEntry, STOCK_LIMITS, usedByRecap } from "@/lib/inventory";
import { isWholeUnit } from "@/lib/units";

/** Item untuk kartu stok (tanpa kolom khusus server). */
export type StockCardItem = Omit<StockItemView, "isChicken">;

/**
 * Isian disimpan sebagai teks agar bisa kosong ("belum dicatat").
 * Sisa stok item berkemasan tetap bisa diisi campuran: kemasan utuh + satuan pakai (2 pack + 3 sachet).
 */
export type StockDraft = { qty: string; units: string; leftPack: string; leftLoose: string };

export type StockEstimate = { qty: number; dateLabel: string; estimated: boolean };

export const EMPTY_DRAFT: StockDraft = { qty: "", units: "", leftPack: "", leftLoose: "" };

const DECIMAL_RE = /^\d{0,6}([.,]\d{0,2})?$/;
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Sisa boleh diisi "kemasan + satuan" untuk item berkemasan dengan isi tetap. */
export function isMixed(item: StockCardItem): boolean {
  return item.purchaseUnit !== null && !item.contentVaries && (item.unitsPerPurchase ?? 0) > 0;
}

/** Jumlah beli boleh desimal kecuali item dibeli dalam satuan pakai yang per biji. */
const qtyWhole = (item: StockCardItem) => item.purchaseUnit === null && isWholeUnit(item.unit);

export function parseNum(text: string): number | null {
  return text === "" ? null : Number(text.replace(",", "."));
}

/** Ubah teks isian sesuai jenisnya; null jika ketikan ditolak (huruf, 3 desimal, terlalu panjang). */
export function sanitizeStockField(item: StockCardItem, field: keyof StockDraft, raw: string): string | null {
  const whole =
    field === "leftPack" ? true : field === "qty" ? qtyWhole(item) : isWholeUnit(item.unit);
  // Satuan per biji: hanya angka bulat. Ketikan lain (koma, huruf) ditolak, bukan dibuang diam-diam (7,5 ≠ 75).
  if (whole) return /^\d{0,6}$/.test(raw) ? raw : null;
  return DECIMAL_RE.test(raw) ? raw : null;
}

/** Isian → nilai stok (satuan pakai untuk sisa). */
export function draftToEntry(item: StockCardItem, d: StockDraft): StockEntry {
  const pack = parseNum(d.leftPack);
  const loose = parseNum(d.leftLoose);
  const leftover =
    isMixed(item) && (pack !== null || loose !== null)
      ? round2((pack ?? 0) * (item.unitsPerPurchase ?? 0) + (loose ?? 0))
      : loose;
  return {
    boughtQty: parseNum(d.qty),
    boughtUnits: item.contentVaries ? parseNum(d.units) : null,
    leftover,
  };
}

/** Nilai tersimpan → isian (sisa item berkemasan dipecah: kemasan utuh + sisanya). */
export function entryToDraft(item: StockCardItem, e: StockEntry | undefined): StockDraft {
  if (!e) return EMPTY_DRAFT;
  const text = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));
  let leftPack = "";
  let leftLoose = text(e.leftover);
  if (isMixed(item) && e.leftover !== null && e.leftover > 0) {
    const upp = item.unitsPerPurchase ?? 1;
    const packs = Math.floor(e.leftover / upp + 1e-9);
    const rest = round2(e.leftover - packs * upp);
    leftPack = packs > 0 ? String(packs) : "";
    leftLoose = packs > 0 && rest === 0 ? "" : text(rest);
  }
  return { qty: text(e.boughtQty), units: text(e.boughtUnits), leftPack, leftLoose };
}

/** Pesan kesalahan isian stok satu item, atau null jika valid. */
export function stockDraftError(item: StockCardItem, d: StockDraft): string | null {
  const e = draftToEntry(item, d);
  const max = formatNumber(STOCK_LIMITS.qtyMax);
  for (const v of [e.boughtQty, e.boughtUnits, e.leftover]) {
    if (v !== null && (!Number.isFinite(v) || v > STOCK_LIMITS.qtyMax)) return `Maksimal ${max}.`;
  }
  if (e.boughtQty === 0 && e.boughtUnits !== null && e.boughtUnits > 0) {
    return `Ada isi yang didapat, tapi jumlah belinya 0.`;
  }
  return null;
}

const fieldClass =
  "h-12 w-full rounded-row bg-white/70 pl-3 text-right text-[18px] font-bold tabular-nums ring-1 ring-line focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-300";

function NumberField({
  label,
  ariaLabel,
  value,
  suffix,
  decimal,
  invalid,
  onChange,
}: {
  label: string;
  ariaLabel: string;
  value: string;
  suffix: string;
  decimal: boolean;
  invalid: boolean;
  onChange: (raw: string) => void;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block truncate text-[13px] font-medium text-ink-soft">{label}</span>
      <span className="relative block">
        <input
          inputMode={decimal ? "decimal" : "numeric"}
          aria-label={ariaLabel}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="—"
          className={cn(
            fieldClass,
            suffix.length > 6 ? "pr-[5.5rem]" : suffix.length > 3 ? "pr-[4.25rem]" : "pr-10",
            invalid && "ring-2 ring-sambal-300",
          )}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-[14px] text-ink-soft">
          {suffix}
        </span>
      </span>
    </label>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="min-w-0 rounded-row bg-white/55 px-2.5 py-2">
      <dt className="text-[12px] leading-tight text-ink-soft">{label}</dt>
      <dd className={cn("mt-0.5 text-[14px] leading-tight tabular-nums sm:text-[15px]", strong ? "font-bold" : "font-semibold")}>
        {value}
      </dd>
    </div>
  );
}

/**
 * Kartu stok semua item dipantau (D-36, T-43 2b-2): belanja kapan saja, sisa stok saat menghitung stok
 * (tidak harus setiap hari), lalu stok tersedia → sisa seharusnya → selisih.
 */
export function StockCard({
  items,
  drafts,
  previousLeftover,
  qtyByMenu,
  salesFilled,
  closed,
  dirty,
  invalid,
  pending,
  savedLabel,
  wasteByItem = {},
  estimates = {},
  onChange,
  onSave,
}: {
  items: StockCardItem[];
  drafts: Record<string, StockDraft>;
  previousLeftover: Record<string, number | null>;
  qtyByMenu: Record<string, number>;
  /** Rekap porsi sudah diisi (total > 0) di layar. */
  salesFilled: boolean;
  closed: boolean;
  dirty: boolean;
  invalid: boolean;
  pending: boolean;
  savedLabel: string | null;
  /** Jumlah item terbuang yang sudah dicatat di Food waste untuk tanggal ini (satuan pakai). */
  wasteByItem?: Record<string, number>;
  /** Stok berjalan (hitungan terakhir + belanja − pemakaian) untuk item yang sisanya kemarin tidak dihitung. */
  estimates?: Record<string, StockEstimate>;
  onChange: (id: string, field: keyof StockDraft, raw: string) => void;
  onSave: () => void;
}) {
  return (
    <section aria-label="Stok item">
      <p className="mb-2 px-1 text-[13px] text-ink-soft">
        Belanja diisi saat belanja. Sisa stok diisi saat menghitung stok, tidak harus setiap hari.
      </p>
      <div className="glass divide-y divide-line/70 rounded-panel">
        {items.map((item) => {
          const d = drafts[item.id] ?? EMPTY_DRAFT;
          const err = stockDraftError(item, d);
          const unit = item.unit;
          const whole = isWholeUnit(unit);
          const hasRecipe = Object.keys(item.perPortion).length > 0;
          const used = !hasRecipe ? null : closed ? 0 : salesFilled ? usedByRecap(qtyByMenu, item.perPortion) : null;
          const prev = previousLeftover[item.id] ?? null;
          const entry = draftToEntry(item, d);
          const s = err
            ? null
            : computeStockDay({
                previousLeftover: prev,
                entry,
                conversion: item.conversion.value,
                contentVaries: item.contentVaries,
                whole,
                usedByRecap: used,
              });
          const buyUnit = item.purchaseUnit ?? unit;
          const mixed = isMixed(item);
          const q = (v: number) => formatQuantity(whole ? Math.round(v) : round2(v), unit);

          return (
            <div key={item.id} className="space-y-3 px-4 py-3.5">
              <div className="flex items-center gap-3">
                <ItemAvatar name={item.name} kind={item.kind} className="size-9 text-[14px]" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[16px] font-semibold">{item.name}</p>
                  <p className="text-[12px] text-ink-soft">
                    {prev !== null
                      ? `Sisa terakhir ${q(prev)}`
                      : estimates[item.id]
                        ? `${estimates[item.id].estimated ? "Perkiraan stok ±" : "Sisa terakhir "}${q(estimates[item.id].qty)} (dihitung ${estimates[item.id].dateLabel})`
                        : "Sisa stok belum pernah dihitung"}
                    {mixed ? ` · 1 ${item.purchaseUnit} = ${formatNumber(item.unitsPerPurchase ?? 0, 0, 2)} ${unit}` : ""}
                  </p>
                </div>
              </div>

              {(() => {
                const buyFields = [
                  <NumberField
                    key="qty"
                    label="Dibeli"
                    ariaLabel={`Dibeli ${item.name}`}
                    value={d.qty}
                    suffix={buyUnit}
                    decimal={!qtyWhole(item)}
                    invalid={Boolean(err)}
                    onChange={(v) => onChange(item.id, "qty", v)}
                  />,
                  ...(item.contentVaries
                    ? [
                        <NumberField
                          key="units"
                          label="Isinya jadi (opsional)"
                          ariaLabel={`Isinya jadi berapa ${unit} ${item.name}`}
                          value={d.units}
                          suffix={unit}
                          decimal={!whole}
                          invalid={Boolean(err)}
                          onChange={(v) => onChange(item.id, "units", v)}
                        />,
                      ]
                    : []),
                ];
                const leftFields = mixed
                  ? [
                      <NumberField
                        key="pack"
                        label="Sisa stok"
                        ariaLabel={`Sisa stok ${item.name} (${item.purchaseUnit} utuh)`}
                        value={d.leftPack}
                        suffix={item.purchaseUnit ?? ""}
                        decimal={false}
                        invalid={Boolean(err)}
                        onChange={(v) => onChange(item.id, "leftPack", v)}
                      />,
                      <NumberField
                        key="loose"
                        label={`+ ${unit} lepas`}
                        ariaLabel={`Sisa stok ${item.name} (${unit} lepas)`}
                        value={d.leftLoose}
                        suffix={unit}
                        decimal={!whole}
                        invalid={Boolean(err)}
                        onChange={(v) => onChange(item.id, "leftLoose", v)}
                      />,
                    ]
                  : [
                      <NumberField
                        key="left"
                        label="Sisa stok"
                        ariaLabel={`Sisa stok ${item.name}`}
                        value={d.leftLoose}
                        suffix={unit}
                        decimal={!whole}
                        invalid={Boolean(err)}
                        onChange={(v) => onChange(item.id, "leftLoose", v)}
                      />,
                    ];
                // Belanja dan sisa satu baris bila cukup (2 isian); selain itu baris belanja lalu baris sisa.
                return buyFields.length + leftFields.length <= 2 ? (
                  <div className="grid grid-cols-2 gap-3">{[...buyFields, ...leftFields]}</div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">{buyFields}</div>
                    <div className="grid grid-cols-2 gap-3">{leftFields}</div>
                  </div>
                );
              })()}
              {item.contentVaries ? (
                <p className="-mt-1 text-[12px] text-ink-soft">
                  {s?.conversionToday != null
                    ? `Hari ini 1 ${buyUnit} ≈ ${formatNumber(s.conversionToday, 0, 1)} ${unit}.`
                    : `Isi asli opsional, untuk hitungan lebih akurat.`}
                  {item.conversion.source === "rata-rata"
                    ? ` Rata-rata 14 hari ≈ ${formatNumber(item.conversion.value, 0, 1)}/${buyUnit}.`
                    : ""}
                </p>
              ) : null}

              {err ? (
                <p role="alert" className="text-[13px] font-semibold text-sambal-700">
                  {err}
                </p>
              ) : s ? (
                <div className="space-y-2">
                  {s.available !== null ? (
                    <dl className="grid grid-cols-3 gap-2">
                      <Stat label="Tersedia" value={s.available !== null ? `${s.estimated ? "≈ " : ""}${q(s.available)}` : "—"} />
                      <Stat label="Terpakai" value={used !== null ? q(used) : "—"} />
                      <Stat label="Sisa seharusnya" value={s.expectedLeftover !== null ? q(s.expectedLeftover) : "—"} strong />
                    </dl>
                  ) : null}
                  <DifferenceNote
                    day={s}
                    hasPrevious={prev !== null}
                    hasRecipe={hasRecipe}
                    salesKnown={used !== null}
                    wasted={wasteByItem[item.id] ?? 0}
                    format={q}
                  />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 px-1">
        <p
          className={cn("text-[13px]", dirty ? "font-semibold text-sambal-700" : "text-ink-soft")}
          aria-live="polite"
        >
          {dirty ? "Stok belum disimpan." : (savedLabel ?? "Stok tanggal ini belum dicatat.")}
        </p>
        <Button variant="secondary" onClick={onSave} disabled={pending || !dirty || invalid} className="shrink-0">
          {pending ? "Menyimpan…" : "Simpan stok"}
        </Button>
      </div>
    </section>
  );
}

function DifferenceNote({
  day,
  hasPrevious,
  hasRecipe,
  salesKnown,
  wasted,
  format,
}: {
  day: StockDay;
  hasPrevious: boolean;
  hasRecipe: boolean;
  salesKnown: boolean;
  wasted: number;
  format: (v: number) => string;
}) {
  const base = "px-1 text-[13px] leading-snug";
  const muted = (text: string) => <p className={cn(base, "text-ink-soft")}>{text}</p>;
  if (!hasRecipe) return muted("Tidak ada di resep, jadi selisih tidak dihitung.");
  if (!hasPrevious) return muted("Selisih muncul setelah sisa stok hari sebelumnya tercatat.");
  if (!salesKnown) return muted("Isi rekap porsi untuk melihat selisih.");
  if (day.difference === null) return muted("Isi sisa stok untuk melihat selisih.");
  // Selisih dikurangi yang sudah dicatat di Food waste → sisanya benar-benar tidak tercatat (T-21).
  const n = round2(day.difference - wasted);
  const approx = day.estimated ? " (perkiraan)" : "";
  const wasteNote =
    wasted > 0 ? (
      <span className="block font-normal text-ink-soft">{format(wasted)} sudah dicatat sebagai food waste.</span>
    ) : null;
  if (n === 0) {
    return (
      <p className={cn(base, "font-semibold text-daun-600")}>
        Cocok dengan hitungan{approx}.{wasteNote}
      </p>
    );
  }
  return (
    <p className={cn(base, "font-semibold text-kriuk-700")}>
      {n > 0
        ? `Selisih ${format(n)} tidak tercatat: waste belum dicatat, dipakai sendiri, atau salah hitung${approx}.`
        : `Sisa ${format(-n)} lebih banyak dari hitungan: cek belanja, rekap, atau food waste${approx}.`}
      {wasteNote}
    </p>
  );
}
