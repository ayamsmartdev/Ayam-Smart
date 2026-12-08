import { cn } from "@/lib/cn";

/** Huruf awal item; warna membedakan bahan baku (biru) dan perlengkapan (keemasan). */
export function ItemAvatar({ name, kind, className }: { name: string; kind: "bahan" | "perlengkapan"; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-row text-[15px] font-bold",
        kind === "perlengkapan" ? "bg-kriuk-50 text-kriuk-700" : "bg-brand-50 text-brand-700",
        className,
      )}
    >
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
