"use client";

import { useState } from "react";
import { ItemAvatar } from "@/components/dashboard/item-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { StockBookItem, StockItemView } from "@/lib/data/stock";
import { formatNumber, formatQuantity } from "@/lib/format";
import { boughtInStockUnits, type StockEntry, STOCK_LIMITS } from "@/lib/inventory";
import { isWholeUnit } from "@/lib/units";

/** Item untuk kartu stok (tanpa kolom khusus server). */
export type StockCardItem = Omit<StockItemView, "isChicken">;

export type StockMode = "belanja" | "opname";

/** Rekomendasi hari ini untuk satu item (D-43). */
export type Suggestion = { buyQty: number; low: boolean; order: number };

/**
 * Isian disimpan sebagai teks agar bisa kosong ("belum dicatat").
 * Hasil stok opname item berkemasan bisa diisi campuran: kemasan utuh + satuan pakai (2 pack + 3 sachet).
 */
export type StockDraft = { qty: string; units: string; leftPack: string; leftLoose: string };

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

/** Ubah teks isian sesuai jenisnya; null jika ketikan ditolak (huruf, 3 desimal, koma di satuan per biji). */
export function sanitizeStockField(item: StockCardItem, field: keyof StockDraft, raw: string): string | null {
  const whole = field === "leftPack" ? true : field === "qty" ? qtyWhole(item) : isWholeUnit(item.unit);
  // Satuan per biji: hanya angka bulat. Ketikan lain ditolak, bukan dibuang diam-diam (7,5 ≠ 75).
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
  for (const v of [e.boughtQty, e.boughtUnits, e.leftover]) {
    if (v !== null && (!Number.isFinite(v) || v > STOCK_LIMITS.qtyMax)) return `Maksimal ${formatNumber(STOCK_LIMITS.qtyMax)}.`;
  }
  if (e.boughtQty === 0 && e.boughtUnits !== null && e.boughtUnits > 0) {
    return "Ada isi yang didapat, tapi jumlah belinya 0.";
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
  label?: string;
  ariaLabel: string;
  value: string;
  suffix: string;
  decimal: boolean;
  invalid: boolean;
  onChange: (raw: string) => void;
}) {
  return (
    <label className="block min-w-0">
      {label ? <span className="mb-1 block truncate text-[13px] font-medium text-ink-soft">{label}</span> : null}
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

type RowProps = {
  item: StockCardItem;
  draft: StockDraft;
  book: StockBookItem;
  onChange: (field: keyof StockDraft, raw: string) => void;
};

/** Angka stok dalam satuan pakai, bulat untuk satuan per biji. */
function quantityFormatter(unit: string) {
  const whole = isWholeUnit(unit);
  return (v: number) => formatQuantity(whole ? Math.round(v) : Math.abs(v) >= 10 ? Math.round(v) : round2(v), unit);
}

/** Mode belanja: satu isian per item; stok berkurang sendiri dari rekap × resep (D-42). */
function BuyRow({ item, draft, book, onChange, low }: RowProps & { low?: boolean }) {
  const [showUnits, setShowUnits] = useState(draft.units !== "");
  const err = stockDraftError(item, draft);
  const q = quantityFormatter(item.unit);
  const whole = isWholeUnit(item.unit);
  const entry = draftToEntry(item, draft);
  const { bought } = boughtInStockUnits(entry, item.conversion.value, item.contentVaries, whole);
  const buyUnit = item.purchaseUnit ?? item.unit;

  return (
    <div className="space-y-2 px-4 py-3">
      <div className="flex items-center gap-3">
        <ItemAvatar name={item.name} kind={item.kind} className="size-9 text-[14px]" />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[16px] font-semibold leading-snug break-words">{item.name}</p>
          <p className="text-[12px] text-ink-soft tabular-nums">
            {low ? (
              <Badge tone="sambal" className="mr-1.5 px-2 py-0 text-[11px]">
                Menipis
              </Badge>
            ) : null}
            <span className="whitespace-nowrap">
              Stok {book.openingEstimated ? "±" : ""}
              {q(book.opening)}
            </span>
            {bought > 0 ? (
              // Baris sendiri: di layar sempit tidak menabrak kotak isian di kanan.
              <span className="block whitespace-nowrap font-semibold text-daun-600">
                → {book.openingEstimated ? "±" : ""}
                {q(book.opening + bought)}
              </span>
            ) : null}
          </p>
        </div>
        <div className="w-[8.5rem] shrink-0 sm:w-40">
          <NumberField
            ariaLabel={`Dibeli ${item.name}`}
            value={draft.qty}
            suffix={buyUnit}
            decimal={!qtyWhole(item)}
            invalid={Boolean(err)}
            onChange={(v) => onChange("qty", v)}
          />
        </div>
      </div>
      {item.contentVaries ? (
        showUnits ? (
          <div className="flex items-center justify-end gap-3 pl-12">
            <span className="text-[12px] text-ink-soft">
              {entry.boughtQty && entry.boughtUnits
                ? `1 ${buyUnit} ≈ ${formatNumber(entry.boughtUnits / entry.boughtQty, 0, 1)} ${item.unit}`
                : `Isi asli (opsional)`}
            </span>
            <div className="w-[8.5rem] shrink-0 sm:w-40">
              <NumberField
                ariaLabel={`Isinya jadi berapa ${item.unit} ${item.name}`}
                value={draft.units}
                suffix={item.unit}
                decimal={!whole}
                invalid={Boolean(err)}
                onChange={(v) => onChange("units", v)}
              />
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowUnits(true)}
            className="ml-12 text-[12px] font-semibold text-brand-700 hover:underline"
          >
            + Isi asli per {buyUnit} (opsional, rata-rata ≈ {formatNumber(item.conversion.value, 0, 1)})
          </button>
        )
      ) : null}
      {err ? (
        <p role="alert" className="pl-12 text-[13px] font-semibold text-sambal-700">
          {err}
        </p>
      ) : null}
    </div>
  );
}

/** Mode stok opname: isi hasil hitung; sistem membandingkan dengan perkiraan buku stok. */
function CountRow({ item, draft, book, onChange, salesFilled, closed }: RowProps & { salesFilled: boolean; closed: boolean }) {
  const err = stockDraftError(item, draft);
  const q = quantityFormatter(item.unit);
  const whole = isWholeUnit(item.unit);
  const entry = draftToEntry(item, draft);
  const { bought } = boughtInStockUnits(entry, item.conversion.value, item.contentVaries, whole);
  const hasRecipe = Object.keys(item.perPortion).length > 0;
  const usageKnown = book.used !== null;
  const expected = book.opening + bought - (book.used ?? 0) - book.wasted;
  const counted = entry.leftover;
  const mixed = isMixed(item);
  const diff = counted !== null && book.lastCounted !== null ? round2(expected - counted) : null;
  const tolerance = whole ? 0.5 : Math.max(Math.abs(expected) * 0.01, 0.01);

  return (
    <div className="space-y-2.5 px-4 py-3">
      <div className="flex items-center gap-3">
        <ItemAvatar name={item.name} kind={item.kind} className="size-9 text-[14px]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] font-semibold">{item.name}</p>
          <p className="text-[12px] text-ink-soft tabular-nums">
            Perkiraan sisa {q(Math.max(0, expected))}
            {book.lastCounted ? "" : " · belum pernah dihitung"}
            {mixed ? ` · 1 ${item.purchaseUnit} = ${formatNumber(item.unitsPerPurchase ?? 0, 0, 2)} ${item.unit}` : ""}
          </p>
        </div>
      </div>
      <div className={cn("grid gap-3 pl-12", mixed ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-2")}>
        {mixed ? (
          <>
            <NumberField
              ariaLabel={`Hasil hitung ${item.name} (${item.purchaseUnit} utuh)`}
              value={draft.leftPack}
              suffix={item.purchaseUnit ?? ""}
              decimal={false}
              invalid={Boolean(err)}
              onChange={(v) => onChange("leftPack", v)}
            />
            <NumberField
              ariaLabel={`Hasil hitung ${item.name} (${item.unit} lepas)`}
              value={draft.leftLoose}
              suffix={`+ ${item.unit}`}
              decimal={!whole}
              invalid={Boolean(err)}
              onChange={(v) => onChange("leftLoose", v)}
            />
          </>
        ) : (
          <NumberField
            ariaLabel={`Hasil hitung ${item.name}`}
            value={draft.leftLoose}
            suffix={item.unit}
            decimal={!whole}
            invalid={Boolean(err)}
            onChange={(v) => onChange("leftLoose", v)}
          />
        )}
      </div>
      {err ? (
        <p role="alert" className="pl-12 text-[13px] font-semibold text-sambal-700">
          {err}
        </p>
      ) : counted === null ? null : diff === null ? (
        <p className="pl-12 text-[13px] text-ink-soft">Jadi stok awal; selisih muncul di stok opname berikutnya.</p>
      ) : hasRecipe && !usageKnown && !closed ? (
        <p className="pl-12 text-[13px] text-ink-soft">
          {salesFilled ? "" : "Rekap porsi tanggal ini belum diisi, jadi perkiraan belum dikurangi penjualan hari ini. "}
          Selisih sementara {q(Math.abs(diff))}.
        </p>
      ) : Math.abs(diff) < tolerance ? (
        <p className="pl-12 text-[13px] font-semibold text-daun-600">Cocok dengan perkiraan.</p>
      ) : (
        <p className="pl-12 text-[13px] font-semibold text-kriuk-700">
          {diff > 0
            ? `Kurang ${q(diff)} dari perkiraan: waste belum dicatat, dipakai sendiri, atau porsi lebih besar dari resep.`
            : `Lebih ${q(-diff)} dari perkiraan: belanja belum dicatat atau porsi lebih kecil dari resep.`}
        </p>
      )}
    </div>
  );
}

/**
 * Kartu stok item dipantau (D-36, D-42). Mode belanja: cukup isi yang dibeli, stok berkurang otomatis dari rekap ×
 * resep dan food waste. Mode stok opname: isi hasil hitung kapan pun pengguna mau, lalu sistem menampilkan selisihnya.
 */
export function StockCard({
  items,
  drafts,
  book,
  mode,
  suggestions = null,
  salesFilled,
  closed,
  dirty,
  invalid,
  pending,
  savedLabel,
  onChange,
  onSave,
}: {
  items: StockCardItem[];
  drafts: Record<string, StockDraft>;
  book: Record<string, StockBookItem>;
  mode: StockMode;
  suggestions?: Record<string, Suggestion> | null;
  salesFilled: boolean;
  closed: boolean;
  dirty: boolean;
  invalid: boolean;
  pending: boolean;
  savedLabel: string | null;
  onChange: (id: string, field: keyof StockDraft, raw: string) => void;
  onSave: () => void;
}) {
  const empty: StockBookItem = { opening: 0, openingEstimated: true, lastCounted: null, used: null, wasted: 0 };
  const [showEnough, setShowEnough] = useState(false);
  // Belanja hari ini: yang perlu dibeli dulu (paling cepat habis), item yang stoknya cukup dilipat (D-43).
  // Item yang sudah diisi tetap tampil walau stoknya cukup.
  const ordered =
    mode === "belanja" && suggestions
      ? [...items].sort((a, b) => (suggestions[a.id]?.order ?? 1e9) - (suggestions[b.id]?.order ?? 1e9))
      : items;
  const needsBuy = (i: StockCardItem) =>
    !suggestions || (suggestions[i.id]?.buyQty ?? 0) > 0 || (drafts[i.id] ?? EMPTY_DRAFT).qty !== "";
  const visible = mode === "belanja" && !showEnough ? ordered.filter(needsBuy) : ordered;
  const hidden = ordered.length - visible.length;
  return (
    <section aria-label={mode === "belanja" ? "Belanja" : "Stok opname"}>
      <div className="glass divide-y divide-line/70 rounded-panel">
        {visible.map((item) =>
          mode === "belanja" ? (
            <BuyRow
              key={item.id}
              item={item}
              draft={drafts[item.id] ?? EMPTY_DRAFT}
              book={book[item.id] ?? empty}
              low={suggestions?.[item.id]?.low}
              onChange={(f, v) => onChange(item.id, f, v)}
            />
          ) : (
            <CountRow
              key={item.id}
              item={item}
              draft={drafts[item.id] ?? EMPTY_DRAFT}
              book={book[item.id] ?? empty}
              salesFilled={salesFilled}
              closed={closed}
              onChange={(f, v) => onChange(item.id, f, v)}
            />
          ),
        )}
        {mode === "belanja" && suggestions && (hidden > 0 || showEnough) ? (
          <button
            type="button"
            onClick={() => setShowEnough((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-[14px] font-semibold text-brand-700 hover:bg-white/50"
          >
            {showEnough ? "Sembunyikan item yang stoknya cukup" : `Stok cukup (${hidden} item)`}
            <span aria-hidden="true">{showEnough ? "−" : "+"}</span>
          </button>
        ) : null}
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 px-1">
        <p
          className={cn("text-[13px]", dirty ? "font-semibold text-sambal-700" : "text-ink-soft")}
          aria-live="polite"
        >
          {dirty ? "Belum disimpan." : (savedLabel ?? "Belum ada catatan di tanggal ini.")}
        </p>
        <Button variant="secondary" onClick={onSave} disabled={pending || !dirty || invalid} className="shrink-0">
          {pending ? "Menyimpan…" : mode === "belanja" ? "Simpan belanja" : "Simpan stok opname"}
        </Button>
      </div>
    </section>
  );
}
