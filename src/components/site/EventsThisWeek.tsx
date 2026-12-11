import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Calendar } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useDiscovery } from "@/hooks/useDiscovery";
import { chicagoNow, eventTimeLabel, occurrenceEnded, occurrencePath, offsetDate } from "@/lib/discovery";

type Ev = {
  id: string; title: string; tag: string | null;
  location: string | null; event_date: string | null;
  start_time: string | null; end_time: string | null;
  href?: string;
  businesses?: { slug?: string | null; name?: string | null } | null;
};

function weekRange() {
  const start = chicagoNow().date;
  return { start, end: offsetDate(start, 6) };
}

export function EventsThisWeek() {
  const [ownerEvents, setOwnerEvents] = useState<Ev[]>([]);
  const discovery = useDiscovery();
  const { end } = weekRange();
  const editorialEvents: Ev[] = (discovery.data ?? [])
    .filter((event) => event.event_date <= end && !occurrenceEnded(event))
    .map((event) => ({
      id: event.id, title: event.title, tag: event.category, location: event.venue,
      event_date: event.event_date, start_time: eventTimeLabel(event.start_time),
      end_time: event.end_time ? eventTimeLabel(event.end_time) : null, href: occurrencePath(event),
    }));
  const events = [...editorialEvents, ...ownerEvents]
    .sort((a, b) => (a.event_date ?? "").localeCompare(b.event_date ?? "")).slice(0, 8);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { start, end } = weekRange();
    supabase
      .from("business_events")
      .select("id,title,tag,location,event_date,start_time,end_time,businesses!inner(slug,name)")
      .eq("is_public", true)
      .eq("businesses.is_demo", false)
      .eq("businesses.is_published", true)
      .gte("event_date", start)
      .lte("event_date", end)
      .order("event_date")
      .limit(8)
      .then(({ data }) => { setOwnerEvents(data ?? []); setLoading(false); });
  }, []);

  return (
    <section className="py-16 md:py-20">
      <div className="container-tight">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-primary">On the calendar</p>
            <h2 className="mt-3 font-display text-3xl font-bold md:text-4xl">Events This Week</h2>
          </div>
          <Button asChild variant="outline" className="rounded-full">
            <Link to="/calendar">View Full Calendar <ArrowRight className="ml-1.5 h-4 w-4" /></Link>
          </Button>
        </div>

        {!loading && !discovery.isLoading && events.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-border bg-card p-10 text-center">
            <p className="text-muted-foreground">{discovery.isError ? "The public event schedule could not load." : "No public events are scheduled in the next seven days."}</p>
            <Button asChild className="mt-5 rounded-full"><Link to="/calendar">Open full calendar</Link></Button>
          </div>
        ) : (
          <ul className="mt-10 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {events.map((e) => {
              const inner = (
                <>
                  <div className="grid h-16 w-16 flex-none place-items-center rounded-xl bg-secondary text-secondary-foreground">
                    <div className="text-center leading-none">
                      <div className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
                        {e.event_date ? new Date(e.event_date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short" }) : ""}
                      </div>
                      <div className="font-display text-base font-bold">
                        {e.event_date ? new Date(e.event_date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}
                      </div>
                    </div>
                  </div>
                  <div className="min-w-0">
                    {e.tag && <span className="rounded-full bg-accent/30 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">{e.tag}</span>}
                    <h3 className="mt-1.5 font-display text-lg font-semibold leading-tight">{e.title}</h3>
                    <p className="text-sm text-muted-foreground">
                      {e.location}{e.start_time ? ` · ${e.start_time}${e.end_time ? `–${e.end_time}` : ""}` : ""}
                      {e.businesses?.name ? ` · ${e.businesses.name}` : ""}
                    </p>
                  </div>
                  {(e.href || e.businesses?.slug) && <ArrowUpRight className="hidden h-4 w-4 text-muted-foreground transition group-hover:text-primary md:block" />}
                </>
              );
              return (
                <li key={e.id} className="group">
                  {e.href || e.businesses?.slug ? (
                    <Link to={e.href ?? `/food-trucks/${e.businesses?.slug}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-5 p-5 transition hover:bg-muted/50">
                      {inner}
                    </Link>
                  ) : (
                    <div className="grid grid-cols-[auto_1fr_auto] items-center gap-5 p-5">{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!loading && !discovery.isLoading && events.length === 0 && (
          <div className="mt-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Calendar className="h-3.5 w-3.5" /> Check the calendar for future dates
          </div>
        )}
      </div>
    </section>
  );
}