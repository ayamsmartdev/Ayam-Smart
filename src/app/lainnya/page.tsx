import { BasketIcon, SlidersIcon, UploadIcon } from "@/components/icons";
import { GroupedList, ListRow } from "@/components/ui/grouped-list";
import { PageHeader } from "@/components/ui/page-header";

const iconBox = "grid size-10 place-items-center rounded-row bg-brand-50 text-brand-700";

export default function LainnyaPage() {
  return (
    <>
      <PageHeader title="Lainnya" />
      <div className="space-y-6">
        <GroupedList>
          <ListRow
            href="/bahan"
            leading={<span className={iconBox}><BasketIcon className="size-5" /></span>}
            title="Bahan yang perlu disiapkan"
            subtitle="Rekomendasi beli 7 hari dan catat stok ayam"
          />
          <ListRow
            href="/pengaturan"
            leading={<span className={iconBox}><SlidersIcon className="size-5" /></span>}
            title="Menu & resep"
            subtitle="Kategori menu, resep per porsi, cadangan stok"
          />
          <ListRow
            href="/import"
            leading={<span className={iconBox}><UploadIcon className="size-5" /></span>}
            title="Import data CSV"
            subtitle="Masukkan riwayat penjualan sekaligus"
          />
        </GroupedList>

      </div>
    </>
  );
}
