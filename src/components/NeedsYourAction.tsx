import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { TonePill } from "@/components/booking/bookingUi";
import { ROLE_LABEL, actionHref, deadlineLabel, describeAction, useActionItems } from "@/lib/actions";

/**
 * "Needs your action", at the top of the dashboard: everything only this user can resolve, in the
 * server's order (soonest deadline first). Dual-role users see one list with each row tagged.
 */
export function NeedsYourAction({ showRole }: { showRole: boolean }) {
  const { data, isLoading, isError, refetch } = useActionItems(true, { refetchOnMount: "always" });
  const items = data?.items ?? [];

  return (
    <section aria-labelledby="needs-title">
      <h2 id="needs-title" className="text-xl font-bold mb-4">Needs your action</h2>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : isError ? (
        <p className="text-sm text-muted-foreground">
          Couldn't load what needs you.{" "}
          <button type="button" onClick={() => refetch()} className="font-medium text-[#3a47c2] hover:underline">Try again</button>
        </p>
      ) : items.length === 0 ? (
        <p className="rounded-xl border bg-card px-5 py-4 text-sm text-muted-foreground">Nothing needs you right now.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col divide-y rounded-xl border bg-card p-0">
          {items.map(item => {
            const href = actionHref(item);
            const { title, detail } = describeAction(item);
            const left = deadlineLabel(item.deadline);
            const body = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <b className="text-sm font-medium text-[#1a1d25]">{title}</b>
                    {showRole && <TonePill tone="neutral">{ROLE_LABEL[item.role]}</TonePill>}
                    {item.context?.self_booking && <TonePill tone="brand">Your own booking</TonePill>}
                  </span>
                  {detail && <span className="mt-1 block truncate text-xs leading-4 text-[#656972]">{detail}</span>}
                </span>
                {left && <TonePill tone={left.tone}>{left.text}</TonePill>}
                {href && <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-[#656972]" />}
              </>
            );
            return (
              <li key={item.id}>
                {href ? (
                  <Link to={href} className="flex items-center gap-3 px-5 py-3 hover:bg-[#f8faff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3a47c2]">
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 px-5 py-3">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
