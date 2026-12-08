"use client";

import Link from "next/link";
import { useState } from "react";
import {
  createIngredient,
  deleteIngredient,
  setIngredientActive,
  updateIngredient,
} from "@/actions/ingredients";
import { useActionRunner } from "@/components/hooks/use-action-runner";
import { PlusIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, DialogError } from "@/components/ui/confirm-dialog";
import { Segmented } from "@/components/ui/segmented";
import { Toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import type { ItemKind } from "@/lib/item-input";
import { PURCHASE_UNIT_SUGGESTIONS, STOCK_UNIT_SUGGESTIONS } from "@/lib/units";

type Ingredient = {
  id: string;
  name: string;
  kind: ItemKind;
  unit: string;
  trackStock: boolean;
  purchaseUnit: string | null;
  unitsPerPurchase: number | null;
  contentVaries: boolean;
  isActive: boolean;
  inUse: boolean;
  hasPurchases: boolean;
};

type FormValue = {
  name: string;
  kind: ItemKind;
  unit: string;
  trackStock: boolean;
  purchaseUnit: string | null;
  unitsPerPurchase: string | null;
  contentVaries: boolean;
};

type DialogState =
  | { mode: "closed" }
  | { mode: "create" }
  | { mode: "edit"; item: Ingredient }
  | { mode: "delete"; item: Ingredient };

const fieldClass =
  "min-h-12 w-full rounded-row bg-white/70 px-3 text-[16px] ring-1 ring-line focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-300 disabled:opacity-60";
const toggleRow = "flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-row bg-white/55 px-3 py-2";

const fmt = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 2 });

/** "1 pack = 15 sachet" / "1 kg ≈ 9 potong". */
export function packLabel(i: Pick<Ingredient, "unit" | "purchaseUnit" | "unitsPerPurchase" | "contentVaries">): string | null {
  if (!i.purchaseUnit || i.unitsPerPurchase === null) return null;
  // kg ↔ gram dan liter ↔ ml sudah jelas, tidak perlu ditulis.
  if ((i.purchaseUnit === "kg" && i.unit === "gram") || (i.purchaseUnit === "liter" && i.unit === "ml")) return null;
  return `1 ${i.purchaseUnit} ${i.contentVaries ? "≈" : "="} ${fmt(i.unitsPerPurchase)} ${i.unit}`;
}

function Toggle({
  checked,
  onChange,
  title,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  title: string;
  hint: string;
  disabled?: boolean;
}) {
  return (
    <label className={cn(toggleRow, disabled && "cursor-not-allowed opacity-60")}>
      <span>
        <span className="block text-[15px] font-medium">{title}</span>
        <span className="block text-[13px] text-ink-soft">{hint}</span>
      </span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 shrink-0 accent-brand-600"
      />
    </label>
  );
}

function IngredientForm({
  initial,
  pending,
  onSubmit,
}: {
  initial?: Ingredient;
  pending: boolean;
  onSubmit: (value: FormValue) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [kind, setKind] = useState<ItemKind>(initial?.kind ?? "bahan");
  const [unit, setUnit] = useState(initial?.unit ?? "");
  const [trackStock, setTrackStock] = useState(initial?.trackStock ?? true);
  const [usePack, setUsePack] = useState(Boolean(initial?.purchaseUnit));
  const [purchaseUnit, setPurchaseUnit] = useState(initial?.purchaseUnit ?? "");
  const [perPack, setPerPack] = useState(
    initial?.unitsPerPurchase != null ? String(initial.unitsPerPurchase).replace(".", ",") : "",
  );
  const [contentVaries, setContentVaries] = useState(initial?.contentVaries ?? false);
  const unitLocked = Boolean(initial?.inUse);
  const packLocked = Boolean(initial?.hasPurchases);

  const unitText = unit.trim().toLowerCase() || "satuan pakai";
  const packText = purchaseUnit.trim().toLowerCase() || "kemasan";
  const perPackNum = Number(perPack.replace(",", "."));
  const preview =
    usePack && purchaseUnit.trim() && perPackNum > 0
      ? `1 ${packText} ${contentVaries ? "≈" : "="} ${fmt(perPackNum)} ${unitText}`
      : null;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({
          name,
          kind,
          unit,
          trackStock,
          purchaseUnit: usePack ? purchaseUnit : null,
          unitsPerPurchase: usePack ? perPack : null,
          contentVaries: usePack && contentVaries,
        });
      }}
    >
      <label className="block">
        <span className="mb-1.5 block text-[14px] font-medium text-ink-soft">Nama item</span>
        <input
          className={fieldClass}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          required
          autoFocus
          placeholder="Contoh: Saos sambal sachet"
        />
      </label>

      <div>
        <span className="mb-1.5 block text-[14px] font-medium text-ink-soft">Jenis</span>
        <Segmented
          label="Jenis item"
          value={kind}
          onChange={setKind}
          options={[
            { value: "bahan", label: "Bahan baku" },
            { value: "perlengkapan", label: "Perlengkapan" },
          ]}
        />
      </div>

      <label className="block">
        <span className="mb-1.5 block text-[14px] font-medium text-ink-soft">Satuan pakai</span>
        <input
          className={fieldClass}
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          list="unit-suggestions"
          maxLength={20}
          required
          disabled={unitLocked}
          placeholder="Contoh: sachet, potong, gram"
        />
        <datalist id="unit-suggestions">
          {STOCK_UNIT_SUGGESTIONS.map((u) => (
            <option key={u} value={u} />
          ))}
        </datalist>
        <span className="mt-1.5 block text-[13px] text-ink-soft">
          {unitLocked
            ? "Dikunci karena item ini sudah dipakai di resep, waste, atau catatan stok."
            : "Satuan terkecil yang dipakai di resep dan saat menghitung sisa."}
        </span>
      </label>

      <Toggle
        checked={usePack}
        onChange={setUsePack}
        disabled={packLocked}
        title="Dibeli dalam kemasan lain"
        hint={packLocked ? "Dikunci karena sudah ada catatan belanja." : "Mis. beli per pack, isinya dipakai per sachet."}
      />
      {usePack ? (
        <div className="space-y-3 rounded-row bg-white/40 p-3 ring-1 ring-line/60">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1.5 block text-[14px] font-medium text-ink-soft">Satuan beli</span>
              <input
                className={fieldClass}
                value={purchaseUnit}
                onChange={(e) => setPurchaseUnit(e.target.value)}
                list="pack-suggestions"
                maxLength={20}
                required
                disabled={packLocked}
                placeholder="pack"
              />
              <datalist id="pack-suggestions">
                {PURCHASE_UNIT_SUGGESTIONS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[14px] font-medium text-ink-soft">Isi per {packText}</span>
              <input
                className={fieldClass}
                value={perPack}
                onChange={(e) => setPerPack(e.target.value.replace(/[^\d.,]/g, ""))}
                inputMode="decimal"
                required
                placeholder="15"
              />
            </label>
          </div>
          <p className="text-[14px] font-medium text-ink" aria-live="polite">
            {preview ?? `Isi berapa ${unitText} dalam 1 ${packText}?`}
          </p>
          <Toggle
            checked={contentVaries}
            onChange={setContentVaries}
            title="Isinya tidak selalu sama"
            hint="Mis. ayam per kg. Isi asli boleh dicatat saat belanja; rekomendasi memakai rata-ratanya."
          />
        </div>
      ) : null}

      <Toggle
        checked={trackStock}
        onChange={setTrackStock}
        title="Pantau stok"
        hint="Stok dihitung otomatis dari belanja dan rekap. Matikan untuk item yang tidak perlu diurus."
      />

      <Button type="submit" className="w-full" disabled={pending || name.trim().length === 0 || unit.trim().length === 0}>
        {pending ? "Menyimpan…" : "Simpan item"}
      </Button>
    </form>
  );
}

export function IngredientManager({ ingredients }: { ingredients: Ingredient[] }) {
  const { run: runAction, pending, toast, clearToast, needPin, dialogError, clearDialogError } =
    useActionRunner();
  const [dialog, setDialog] = useState<DialogState>({ mode: "closed" });

  const openDialog = (next: DialogState) => {
    clearDialogError();
    setDialog(next);
  };
  const close = () => openDialog({ mode: "closed" });
  const run = (action: Parameters<typeof runAction>[0]) =>
    runAction(action, { inDialog: true, onSuccess: close, onPinLost: close });

  return (
    <section aria-labelledby="ingredient-list-title">
      <div className="mb-2 flex items-end justify-between gap-3 px-1">
        <div>
          <h2 id="ingredient-list-title" className="text-[15px] font-semibold text-ink-soft">
            Bahan &amp; perlengkapan
          </h2>
          <p className="text-[13px] text-ink-soft">Dipakai di resep, catatan stok, dan food waste.</p>
        </div>
        <Button onClick={() => openDialog({ mode: "create" })} className="shrink-0 px-4">
          <PlusIcon className="size-5" />
          Tambah
        </Button>
      </div>

      <ul className="glass divide-y divide-line/70 overflow-hidden rounded-panel">
        {ingredients.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => openDialog({ mode: "edit", item })}
              className={cn(
                "flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-white/50",
                !item.isActive && "bg-ink/[.03]",
              )}
            >
              <span
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-row text-[15px] font-bold",
                  item.kind === "perlengkapan" ? "bg-kriuk-50 text-kriuk-700" : "bg-brand-50 text-brand-700",
                )}
                aria-hidden="true"
              >
                {item.name.charAt(0)}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate text-[16px] font-medium", !item.isActive && "text-ink-soft")}>
                  {item.name}
                </span>
                <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[13px] text-ink-soft">
                  {item.kind === "perlengkapan" ? "Perlengkapan" : "Bahan"} · per {item.unit}
                  {packLabel(item) ? <Badge tone="kriuk">{packLabel(item)}</Badge> : null}
                  {/* Sejak D-43 semua item dipantau secara bawaan; yang ditandai hanya pengecualiannya. */}
                  {!item.trackStock ? <Badge tone="neutral">Tidak dipantau</Badge> : null}
                  {!item.isActive ? <Badge>Nonaktif</Badge> : null}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      {needPin ? (
        <Link
          href="/pin?next=/pengaturan"
          className="mt-4 block rounded-panel bg-sambal-50 px-4 py-3 text-[15px] font-semibold text-sambal-700"
        >
          Masukkan PIN lagi
        </Link>
      ) : null}

      <ConfirmDialog open={dialog.mode === "create"} onClose={close} title="Tambah item">
        {dialog.mode === "create" ? (
          <IngredientForm pending={pending} onSubmit={(v) => run(() => createIngredient(v))} />
        ) : null}
        <DialogError message={dialogError} />
        <Button variant="plain" onClick={close} disabled={pending}>
          Batal
        </Button>
      </ConfirmDialog>

      <ConfirmDialog open={dialog.mode === "edit"} onClose={close} title="Ubah item">
        {dialog.mode === "edit" ? (
          <>
            <IngredientForm
              key={dialog.item.id}
              initial={dialog.item}
              pending={pending}
              onSubmit={(v) => {
                const id = dialog.item.id;
                run(() => updateIngredient(id, v));
              }}
            />
            <DialogError message={dialogError} />
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => {
                const { id, isActive } = dialog.item;
                run(() => setIngredientActive(id, !isActive));
              }}
            >
              {dialog.item.isActive ? "Nonaktifkan" : "Aktifkan lagi"}
            </Button>
            <Button variant="dangerSoft" disabled={pending} onClick={() => openDialog({ mode: "delete", item: dialog.item })}>
              Hapus item
            </Button>
          </>
        ) : null}
        <Button variant="plain" onClick={close} disabled={pending}>
          Batal
        </Button>
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog.mode === "delete"}
        onClose={close}
        title="Hapus item?"
        description={
          dialog.mode === "delete"
            ? `"${dialog.item.name}" akan dihapus permanen. Item yang sudah dipakai di resep, waste, atau catatan stok tidak bisa dihapus; nonaktifkan saja.`
            : undefined
        }
      >
        {dialogError ? (
          <>
            <DialogError message={dialogError} />
            {dialog.mode === "delete" && dialog.item.isActive ? (
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() => {
                  const id = dialog.item.id;
                  run(() => setIngredientActive(id, false));
                }}
              >
                Nonaktifkan saja
              </Button>
            ) : null}
          </>
        ) : (
          <Button
            variant="danger"
            disabled={pending}
            onClick={() => {
              if (dialog.mode !== "delete") return;
              const id = dialog.item.id;
              run(() => deleteIngredient(id));
            }}
          >
            {pending ? "Menghapus…" : "Ya, hapus"}
          </Button>
        )}
        <Button variant="plain" onClick={close} disabled={pending}>
          Batal
        </Button>
      </ConfirmDialog>

      <Toast message={toast} onDone={clearToast} />
    </section>
  );
}
