import Link from "next/link";
import { AlertIcon, CheckCircleIcon, ChevronRightIcon, InfoIcon } from "@/components/icons";
import { Panel, PanelTitle } from "@/components/ui/panel";
import type { AdviceItem, AdviceTone } from "@/lib/advice";
import { cn } from "@/lib/cn";

const toneStyle: Record<AdviceTone, { icon: typeof InfoIcon; box: string }> = {
  warn: { icon: AlertIcon, box: "bg-kriuk-50 text-kriuk-700" },
  good: { icon: CheckCircleIcon, box: "bg-daun-50 text-daun-600" },
  info: { icon: InfoIcon, box: "bg-brand-50 text-brand-700" },
};

/** Panel "Saran hari ini" (T-46). Komponen server biasa: tanpa JavaScript tambahan di browser. */
export function AdvicePanel({ items }: { items: AdviceItem[] }) {
  if (items.length === 0) return null;
  return (
    <Panel aria-labelledby="advice-title">
      <PanelTitle id="advice-title" className="mb-3">
        Saran hari ini
      </PanelTitle>
      <ul className="space-y-3">
        {items.map((a) => {
          const { icon: Icon, box } = toneStyle[a.tone];
          return (
            <li key={a.id} className="flex gap-3">
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", box)}>
                <Icon width={20} height={20} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold leading-snug">{a.title}</p>
                <p className="mt-0.5 text-[14px] leading-relaxed text-ink-soft">
                  {a.detail}
                  {a.href ? (
                    <>
                      {" "}
                      <Link
                        href={a.href}
                        className="inline-flex items-center font-semibold whitespace-nowrap text-brand-700 hover:underline"
                      >
                        {a.linkLabel}
                        <ChevronRightIcon width={16} height={16} />
                      </Link>
                    </>
                  ) : null}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
