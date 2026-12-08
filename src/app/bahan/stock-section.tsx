"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveStock } from "@/actions/rekap";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { useLeaveGuard } from "@/components/hooks/use-leave-guard";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Toast } from "@/components/ui/toast";
import { addDays, formatDayLong, relativeDayLabel } from "@/lib/date";
import type { StockBookItem } from "@/lib/data/stock";
import type { StockEntry, StockEntryInput } from "@/lib/inventory";
import {
  draftToEntry,
  EMPTY_DRAFT,
  entryToDraft,
  sanitizeStockField,
  StockCard,
  type StockCardItem,
  type StockDraft,
  stockDraftError,
  type StockMode,
  type Suggestion,
} from "./stock-card";

const MAX_DAYS_BACK = 30;

function formatSavedAt(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/**
 * Catat stok item dipantau di halaman Bahan (D-42): sehari-hari cukup belanja (stok berkurang otomatis dari
 * rekap × resep dan food waste); stok opname kapan pun pengguna mau untuk mengoreksi stok.
 * Dataset aktif (D-37).
 */
export function StockSection({
  items,
  date,
  today,
  entries,
  book,
  qtyByMenu,
  closed,
  stockSavedAt,
  suggestions,
}: {
  items: StockCardItem[];
  date: string;
  today: string;
  entries: Record<string, StockEntry>;
  book: Record<string, StockBookItem>;
  qtyByMenu: Record<string, number>;
  closed: boolean;
  stockSavedAt: string | null;
  /**
   * Rekomendasi per item untuk hari ini: jumlah beli (tombol "Isi sesuai rekomendasi"), menipis, dan urutan
   * paling mendesak (D-43). Null untuk tanggal lain: urutan biasa, tanpa tombol.
   */
  suggestions: Record<string, Suggestion> | null;
}) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, StockDraft>>(() =>
    Object.fromEntries(items.map((i) => [i.id, entryToDraft(i, entries[i.id])])),
  );
  const [savedAt, setSavedAt] = useState(stockSavedAt);
  const [mode, setMode] = useState<StockMode>("belanja");
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [needPin, setNeedPin] = useState(false);
  const [pending, startTransition] = useTransition();
  const { pendingHref, clearPending } = useLeaveGuard(dirty);

  const invalid = items.some((i) => stockDraftError(i, drafts[i.id] ?? EMPTY_DRAFT) !== null);
  const hasValues = items.some((i) => Object.values(drafts[i.id] ?? EMPTY_DRAFT).some((v) => v !== ""));
  const salesTotal = Object.values(qtyByMenu).reduce((a, b) => a + b, 0);
  const prev = addDays(date, -1);
  const next = addDays(date, 1);
  const canPrev = prev >= addDays(today, -MAX_DAYS_BACK);
  const canNext = next <= today;

  const update = (id: string, field: keyof StockDraft, raw: string) => {
    const item = items.find((i) => i.id === id);
    const value = item ? sanitizeStockField(item, field, raw) : null;
    if (value === null) return; // ketikan tidak sesuai format (mis. 3 desimal) diabaikan
    setDrafts((d) => ({ ...d, [id]: { ...(d[id] ?? EMPTY_DRAFT), [field]: value } }));
    setDirty(true);
  };

  /** Isi kolom belanja yang masih kosong dengan rekomendasi (kolom yang sudah diisi tidak ditimpa). */
  const fillSuggestions = () => {
    if (!suggestions) return;
    setDrafts((d) => {
      const next = { ...d };
      for (const i of items) {
        const cur = next[i.id] ?? EMPTY_DRAFT;
        const v = suggestions[i.id]?.buyQty;
        if (cur.qty === "" && v !== undefined && v > 0) next[i.id] = { ...cur, qty: String(v).replace(".", ",") };
      }
      return next;
    });
    setDirty(true);
  };
  const canFill =
    suggestions !== null && items.some((i) => (drafts[i.id] ?? EMPTY_DRAFT).qty === "" && (suggestions[i.id]?.buyQty ?? 0) > 0);

  const payload = (): StockEntryInput[] =>
    items.map((i) => ({ itemId: i.id, ...draftToEntry(i, drafts[i.id] ?? EMPTY_DRAFT) }));

  /** Simpan; hasil kosong = proxy/sesi memotong permintaan (PIN habis). */
  const persist = async (): Promise<boolean> => {
    const result = await saveStock({ date, stock: payload() }).catch(() => null);
    if (!result || !result.ok) {
      setNeedPin(!result || Boolean(result.needPin));
      setToast(result ? result.error : "Stok belum tersimpan. Sesi PIN mungkin habis, masukkan PIN lagi.");
      return false;
    }
    setNeedPin(false);
    setSavedAt(hasValues ? result.savedAt : null);
    setDirty(false);
    setToast(hasValues ? (mode === "belanja" ? "Belanja tersimpan." : "Stok opname tersimpan.") : "Catatan stok tanggal ini dihapus.");
    return true;
  };

  const save = () =>
    startTransition(async () => {
      if (await persist()) router.refresh();
    });

  const saveThenLeave = (href: string) =>
    startTransition(async () => {
      const ok = await persist();
      clearPending();
      if (ok) router.push(href);
    });

  const navClass =
    "grid size-11 place-items-center rounded-full text-brand-700 hover:bg-white/60 aria-disabled:pointer-events-none aria-disabled:opacity-35";

  return (
    <section aria-labelledby="stok-title" className="space-y-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <h2 id="stok-title" className="text-[17px] font-semibold tracking-tight">
          Catat stok
        </h2>
      </div>

      <div className="glass flex items-center justify-between gap-2 rounded-panel p-2">
        <Link
          href={`/bahan?tanggal=${prev}`}
          aria-disabled={!canPrev}
          tabIndex={canPrev ? undefined : -1}
          className={navClass}
          aria-label="Hari sebelumnya"
          scroll={false}
        >
          <ChevronLeftIcon className="size-5" />
        </Link>
        <div className="text-center">
          <p className="text-[16px] font-semibold">{relativeDayLabel(date, today)}</p>
          <p className="text-[13px] text-ink-soft">{formatDayLong(date)}</p>
        </div>
        <Link
          href={`/bahan?tanggal=${next}`}
          aria-disabled={!canNext}
          tabIndex={canNext ? undefined : -1}
          className={navClass}
          aria-label="Hari berikutnya"
          scroll={false}
        >
          <ChevronRightIcon className="size-5" />
        </Link>
      </div>

      <Segmented
        label="Jenis catatan stok"
        value={mode}
        onChange={setMode}
        options={[
          { value: "belanja", label: "Belanja" },
          { value: "opname", label: "Stok opname" },
        ]}
      />

      {mode === "belanja" ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <p className="text-[13px] text-ink-soft">Isi yang dibeli saja. Stok berkurang otomatis dari rekap porsi × resep.</p>
          {canFill ? (
            <Button variant="plain" onClick={fillSuggestions} className="shrink-0">
              Isi sesuai rekomendasi
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="px-1 text-[13px] text-ink-soft">
          Hitung stok yang ada (sebaiknya saat tutup, setelah rekap diisi), lalu isi hasilnya. Boleh sebagian item saja.
          {closed ? " Tanggal ini ditandai warung tutup." : salesTotal === 0 ? " Rekap porsi tanggal ini belum diisi." : ""}
        </p>
      )}

      <StockCard
        items={items}
        drafts={drafts}
        book={book}
        mode={mode}
        suggestions={suggestions}
        salesFilled={salesTotal > 0}
        closed={closed}
        dirty={dirty}
        invalid={invalid}
        pending={pending}
        savedLabel={savedAt ? `Tersimpan ${formatSavedAt(savedAt)}.` : null}
        onChange={update}
        onSave={save}
      />

      {needPin ? (
        <Link
          href="/pin?next=/bahan"
          className="block rounded-panel bg-sambal-50 px-4 py-3 text-[15px] font-semibold text-sambal-700"
        >
          Masukkan PIN lagi
        </Link>
      ) : null}

      <ConfirmDialog
        open={pendingHref !== null}
        onClose={clearPending}
        title="Stok belum disimpan"
        description={`Catatan stok untuk ${relativeDayLabel(date, today).toLowerCase()} akan hilang kalau kamu pindah halaman sekarang.`}
      >
        {!invalid ? (
          <Button onClick={() => pendingHref && saveThenLeave(pendingHref)} disabled={pending}>
            {pending ? "Menyimpan…" : "Simpan lalu pindah"}
          </Button>
        ) : null}
        <Button
          variant="dangerSoft"
          onClick={() => {
            const href = pendingHref;
            setDirty(false);
            clearPending();
            if (href) router.push(href);
          }}
          disabled={pending}
        >
          Pindah tanpa menyimpan
        </Button>
        <Button variant="plain" onClick={clearPending} disabled={pending}>
          Batal
        </Button>
      </ConfirmDialog>

      <Toast message={toast} onDone={() => setToast(null)} />
    </section>
  );
}
