"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { addWaste, deleteWaste, updateWaste } from "@/actions/waste";
import { useActionRunner } from "@/components/hooks/use-action-runner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, DialogError } from "@/components/ui/confirm-dialog";
import { GroupedList, ListRow } from "@/components/ui/grouped-list";
import { Panel, PanelTitle } from "@/components/ui/panel";
import { Segmented } from "@/components/ui/segmented";
import { Toast } from "@/components/ui/toast";
import { addDays, formatDayMonth, formatDayShort } from "@/lib/date";
import { formatQuantity } from "@/lib/format";
import { WASTE_REASON_LABEL, type WasteKind, type WasteReason } from "@/lib/waste";
import { WasteForm, type WasteFormValue, type WasteOption } from "./waste-form";

export type WasteHistoryRow = {
  id: number;
  date: string;
  kind: WasteKind;
  itemId: string;
  itemName: string;
  unit: string;
  qty: number;
  reason: WasteReason;
  note: string | null;
};

type Dialog = { mode: "closed" } | { mode: "edit"; row: WasteHistoryRow } | { mode: "delete"; row: WasteHistoryRow };

type Period = "7" | "30" | "rentang";

/**
 * Catat waste baru + riwayat (bawaan 7 hari; 30 hari atau rentang tanggal sendiri bila diminta).
 * Catatan ≤ 30 hari bisa diubah/dihapus; lebih lama hanya dilihat. Semua aksi cek PIN di server.
 */
export function WasteManager({
  menus,
  bahan,
  rows,
  range,
  today,
  minDate,
}: {
  menus: WasteOption[];
  bahan: WasteOption[];
  /** Catatan 30 hari terakhir. */
  rows: WasteHistoryRow[];
  /** Rentang pilihan pengguna dari URL (`?dari=&sampai=`) beserta catatannya. */
  range: { from: string; to: string; rows: WasteHistoryRow[] } | null;
  today: string;
  minDate: string;
}) {
  const router = useRouter();
  const [period, setPeriod] = useState<Period>(range ? "rentang" : "7");
  const [from, setFrom] = useState(range?.from ?? addDays(today, -6));
  const [to, setTo] = useState(range?.to ?? today);
  const from7 = addDays(today, -6);
  const list =
    period === "rentang" ? (range?.rows ?? []) : period === "7" ? rows.filter((r) => r.date >= from7) : rows;
  const title =
    period === "rentang"
      ? range
        ? `Riwayat ${formatDayMonth(range.from)}–${formatDayMonth(range.to)}`
        : "Riwayat rentang tanggal"
      : `Riwayat ${period} hari`;
  const choose = (p: Period) => {
    setPeriod(p);
    // Kembali ke 7/30 hari: bersihkan rentang di URL (data 30 hari sudah ada di halaman).
    if (p !== "rentang" && range) router.replace("/waste", { scroll: false });
  };
  const { run, pending, toast, clearToast, needPin, dialogError, clearDialogError } = useActionRunner();
  const [dialog, setDialog] = useState<Dialog>({ mode: "closed" });
  const [formKey, setFormKey] = useState(0);
  const close = () => {
    clearDialogError();
    setDialog({ mode: "closed" });
  };

  return (
    <>
      <Panel aria-labelledby="waste-form-title">
        <PanelTitle id="waste-form-title">Catat waste</PanelTitle>
        <div className="mt-4">
          <WasteForm
            key={formKey}
            menus={menus}
            bahan={bahan}
            today={today}
            minDate={minDate}
            pending={pending}
            submitLabel="Catat waste"
            onSubmit={(v) => run(() => addWaste(v), { onSuccess: () => setFormKey((k) => k + 1) })}
          />
        </div>
        {needPin ? (
          <a href="/pin?next=/waste" className="mt-4 block text-[15px] font-semibold text-sambal-700">
            Masukkan PIN lagi
          </a>
        ) : null}
      </Panel>

      <section className="space-y-3">
        <Segmented
          label="Rentang riwayat"
          value={period}
          onChange={choose}
          options={[
            { value: "7", label: "7 hari" },
            { value: "30", label: "30 hari" },
            { value: "rentang", label: "Pilih tanggal" },
          ]}
        />
        {period === "rentang" ? (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (from && to && from <= to) router.push(`/waste?dari=${from}&sampai=${to}`, { scroll: false });
            }}
          >
            <label className="text-[13px] text-ink-soft">
              Dari
              <input
                type="date"
                value={from}
                min={addDays(today, -365)}
                max={to || today}
                onChange={(e) => setFrom(e.target.value)}
                className="mt-1 block h-11 rounded-row bg-white/70 px-3 text-[15px] text-ink ring-1 ring-line"
              />
            </label>
            <label className="text-[13px] text-ink-soft">
              Sampai
              <input
                type="date"
                value={to}
                min={from || addDays(today, -365)}
                max={today}
                onChange={(e) => setTo(e.target.value)}
                className="mt-1 block h-11 rounded-row bg-white/70 px-3 text-[15px] text-ink ring-1 ring-line"
              />
            </label>
            <Button type="submit" variant="secondary" disabled={!from || !to || from > to}>
              Tampilkan
            </Button>
          </form>
        ) : null}
        <GroupedList
          title={`${title} · ${list.length} catatan`}
          footer={list.some((w) => w.date >= minDate) ? "Ketuk catatan untuk mengubah atau menghapus (maks. 30 hari lalu)." : undefined}
        >
          {list.length === 0 ? (
            <li className="px-4 py-4 text-[15px] text-ink-soft">
              {period === "rentang" && !range ? "Pilih tanggal lalu tekan Tampilkan." : "Tidak ada catatan waste."}
            </li>
          ) : (
            list.map((w) => (
              <ListRow
                key={w.id}
                onClick={w.date >= minDate ? () => setDialog({ mode: "edit", row: w }) : undefined}
                title={w.itemName}
                subtitle={`${formatDayShort(w.date)}, ${WASTE_REASON_LABEL[w.reason].toLowerCase()}${w.note ? ` · ${w.note}` : ""}`}
                trailing={
                  <span className="text-[16px] font-semibold tabular-nums text-sambal-700">
                    {formatQuantity(w.qty, w.unit)}
                  </span>
                }
              />
            ))
          )}
        </GroupedList>
      </section>

      <ConfirmDialog open={dialog.mode === "edit"} onClose={close} title="Ubah catatan waste">
        {dialog.mode === "edit" ? (
          <>
            <WasteForm
              key={dialog.row.id}
              menus={menus}
              bahan={bahan}
              today={today}
              minDate={minDate}
              initial={{ ...dialog.row, note: dialog.row.note ?? "" }}
              pending={pending}
              submitLabel="Simpan perubahan"
              onSubmit={(v: WasteFormValue) => {
                const id = dialog.row.id;
                run(() => updateWaste(id, v), { inDialog: true, onSuccess: close, onPinLost: close });
              }}
            />
            <DialogError message={dialogError} />
            <Button variant="dangerSoft" disabled={pending} onClick={() => setDialog({ mode: "delete", row: dialog.row })}>
              Hapus catatan ini
            </Button>
            <Button variant="plain" onClick={close} disabled={pending}>
              Batal
            </Button>
          </>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog.mode === "delete"}
        onClose={close}
        title="Hapus catatan waste?"
        description={
          dialog.mode === "delete"
            ? `${dialog.row.itemName} ${formatQuantity(dialog.row.qty, dialog.row.unit)} (${formatDayShort(dialog.row.date)}) akan dihapus.`
            : undefined
        }
      >
        <DialogError message={dialogError} />
        <Button
          variant="danger"
          disabled={pending}
          onClick={() => {
            if (dialog.mode !== "delete") return;
            const id = dialog.row.id;
            run(() => deleteWaste(id), { inDialog: true, onSuccess: close, onPinLost: close });
          }}
        >
          {pending ? "Menghapus…" : "Hapus"}
        </Button>
        <Button variant="plain" onClick={close} disabled={pending}>
          Batal
        </Button>
      </ConfirmDialog>

      <Toast message={toast} onDone={clearToast} />
    </>
  );
}
