import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { fmt } from "@/lib/utils";
import { AppLayout } from "@/components/AppLayout";
import { monthLabel, summarizeEarnings, type LedgerEntry } from "@/lib/earnings";

type Booking = { id: number; space_id: number; status: string; start_date: string; end_date: string };
type Space = { id: number; name: string };

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border bg-card p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}

/** Owner earnings (backlog #115): totals, months and bookings from the earnings ledger. */
const Earnings = () => {
  const navigate = useNavigate();
  const { data: ledger = [], isLoading, isError } = useQuery<LedgerEntry[]>({
    queryKey: ["broadcaster-ledger"],
    queryFn: () => api.get<LedgerEntry[]>("/api/broadcaster/ledger"),
  });
  const { data: bookings = [] } = useQuery<Booking[]>({
    queryKey: ["broadcaster-bookings-all"],
    queryFn: () => api.get<Booking[]>("/api/broadcaster/bookings"),
  });
  const { data: spaces = [] } = useQuery<Space[]>({
    queryKey: ["broadcaster-spaces"],
    queryFn: () => api.get<Space[]>("/api/broadcaster/spaces"),
  });

  const s = summarizeEarnings(ledger);
  const bookingOf = (id: number) => bookings.find(b => b.id === id);
  const spaceName = (id?: number) => spaces.find(sp => sp.id === id)?.name ?? "Space";

  return (
    <AppLayout activeNav="earnings">
      <div className="mx-auto max-w-5xl space-y-8">
        <div>
          <h1 className="text-3xl font-bold">Earnings</h1>
          <p className="mt-1 text-sm text-muted-foreground">What you've earned from plays on your screens and from cancellation fees. Payouts run every other week.</p>
        </div>

        {isError ? (
          <p className="rounded-xl border bg-card p-6 text-sm text-red-600">Couldn't load your earnings. Try again in a moment.</p>
        ) : isLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : ledger.length === 0 ? (
          <div className="rounded-xl border bg-card p-10 text-center">
            <p className="font-medium">No earnings yet</p>
            <p className="mt-1 text-sm text-muted-foreground">Once an approved booking starts playing on your screens, its plays show up here.</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Stat label="Earned" value={money(s.earned)} sub={`From ${s.bookings.length} booking${s.bookings.length === 1 ? "" : "s"}`} />
              <Stat label="Waiting for payout" value={money(s.waiting)} sub="Paid in the next payout" />
              <Stat label="Paid out" value={money(s.paid)} sub="Already sent to you" />
            </div>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold">By booking</h2>
              <div className="overflow-x-auto rounded-xl border bg-card">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="px-4 py-3 font-medium">Booking</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 text-right font-medium">Earned</th>
                      <th className="px-4 py-3 text-right font-medium">Waiting</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.bookings.map(b => {
                      const bk = bookingOf(b.bookingId);
                      return (
                        <tr key={b.bookingId} onClick={() => navigate(`/bookings/${b.bookingId}`)}
                          className="cursor-pointer border-b last:border-0 hover:bg-muted/50">
                          <td className="px-4 py-3">
                            <span className="block font-medium">{spaceName(bk?.space_id)}</span>
                            <span className="text-xs text-muted-foreground">
                              {bk ? `${day(bk.start_date)} to ${day(bk.end_date)}` : `Booking ${b.bookingId}`}
                            </span>
                          </td>
                          <td className="px-4 py-3">{bk ? fmt(bk.status) : "—"}</td>
                          <td className="px-4 py-3 text-right font-medium tabular-nums">{money(b.earned)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{money(b.waiting)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold">By month</h2>
              <ul className="divide-y rounded-xl border bg-card">
                {s.months.map(m => (
                  <li key={m.month} className="flex items-center justify-between px-4 py-3 text-sm">
                    <span>{monthLabel(m.month)}</span>
                    <span className="font-medium tabular-nums">{money(m.earned)}</span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </AppLayout>
  );
};

export default Earnings;
