"use client";

import { useState } from "react";
import { ItemAvatar } from "@/components/dashboard/item-avatar";
import { Badge } from "@/components/ui/badge";
import { GroupedList, ListRow } from "@/components/ui/grouped-list";
import { Segmented } from "@/components/ui/segmented";
import { formatQuantity } from "@/lib/format";
import { type LeftoverInfo, rankNeeds, type RankedNeed } from "@/lib/dashboard";
import type { ItemNeed } from "@/lib/inventory";
import { isWholeUnit } from "@/lib/units";

/** kg ↔ gram dan liter ↔ ml cukup ditulis satu kali (0,5 kg tidak perlu "≈ 500 g"). */
const sameMeasure = (buyUnit: string, unit: string) =>
  (buyUnit === "kg" && unit === "gram") || (buyUnit === "liter" && unit === "ml");

type Range = "fokus" | "minggu";
function NeedRows({ needs, stock }: { needs: RankedNeed[]; stock: LeftoverInfo[] }) {
  return (
    <>
      {needs.map((n) => {
        const st = stock.find((l) => l.ingredientId === n.item.id);
        const unit = n.item.unit;
        const packed = n.buyUnit !== unit && !sameMeasure(n.buyUnit, unit);
        const inUnits = n.buyQty * n.conversion;
        return (
          <ListRow
            key={n.item.id}
            leading={<ItemAvatar name={n.item.name} kind={n.item.kind} />}
            title={n.item.name}
            subtitle={
              <>
                {n.low ? (
                  <Badge tone="sambal" className="mr-1.5 px-2 py-0 text-[11px]">
                    Menipis
                  </Badge>
                ) : null}
                {n.basis === "pemakaian" ? "Rata-rata pakai" : "Butuh"} {formatQuantity(n.recommended, unit)}
                {st ? (
                  <>
                    {" · "}stok {st.estimated ? "±" : ""}
                    {formatQuantity(isWholeUnit(unit) ? Math.round(st.qty) : Math.round(st.qty * 100) / 100, unit)}
                  </>
                ) : null}
              </>
            }
            trailing={
              n.buyQty > 0 ? (
                <>
                  <p className="text-[18px] font-bold tabular-nums">{formatQuantity(n.buyQty, n.buyUnit)}</p>
                  {packed ? (
                    <p className="text-[12px] text-ink-soft tabular-nums">
                      ≈ {formatQuantity(isWholeUnit(unit) ? Math.round(inUnits) : Math.round(inUnits * 100) / 100, unit)}
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="text-[14px] font-semibold text-daun-600">Stok cukup</p>
              )
            }
          />
        );
      })}
    </>
  );
}

/** Rekomendasi beli semua item (D-36): dalam satuan beli, dikelompokkan bahan baku & perlengkapan. */
export function NeedsView({
  focus,
  week,
  bufferPct,
  focusLabel,
  focusShort,
  weekLabel,
  stock,
}: {
  focus: ItemNeed[];
  week: ItemNeed[];
  bufferPct: number;
  focusLabel: string;
  /** Label singkat tombol, mis. "Besok" atau nama hari. */
  focusShort: string;
  weekLabel: string;
  stock: LeftoverInfo[];
}) {
  const [range, setRange] = useState<Range>("fokus");
  // Urutan: perlu dibeli & paling cepat habis dulu, stok cukup di akhir (D-43).
  const needs = range === "fokus" ? rankNeeds(focus, stock, 1) : rankNeeds(week, stock, 7);
  const groups = [
    { title: "Bahan baku", rows: needs.filter((n) => n.item.kind === "bahan") },
    { title: "Perlengkapan", rows: needs.filter((n) => n.item.kind === "perlengkapan") },
  ].filter((g) => g.rows.length > 0);

  return (
    <div className="space-y-4">
      <Segmented
        label="Rentang kebutuhan"
        value={range}
        onChange={setRange}
        options={[
          { value: "fokus", label: focusShort },
          { value: "minggu", label: "7 hari ke depan" },
        ]}
      />
      <p className="px-1 text-[15px] font-semibold">{range === "fokus" ? focusLabel : `Total ${weekLabel}`}</p>
      {groups.map((g, i) => (
        <GroupedList
          key={g.title}
          title={g.title}
          footer={
            i === groups.length - 1
              ? `Prediksi porsi × resep + cadangan ${bufferPct}%, dikurangi stok tersedia, dibulatkan ke satuan beli.`
              : undefined
          }
        >
          <NeedRows needs={g.rows} stock={stock} />
        </GroupedList>
      ))}
    </div>
  );
}
