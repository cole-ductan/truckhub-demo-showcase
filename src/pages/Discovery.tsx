import { useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { CalendarDays, MapPin } from "lucide-react";
import { SiteHeader } from "@/components/site/SiteHeader";
import { LiveDiscoveryMap } from "@/components/site/LiveDiscoveryMap";
import { SiteFooter } from "@/components/site/SiteFooter";
import { Button } from "@/components/ui/button";
import { useSEO } from "@/hooks/useSEO";
import { useDiscovery, useQueryVendors } from "@/hooks/useDiscovery";
import {
  chicagoNow, directionsUrl, eventCategories, eventDateLabel, eventTimeLabel, occurrenceEnded,
  occurrencePath, offsetDate, type Occurrence,
} from "@/lib/discovery";

function Page({ title, children }: { title: string; children: ReactNode }) {
  return <div className="min-h-screen bg-background">
    <SiteHeader />
    <main className="container-tight min-h-[60vh] pb-16 pt-28">
      <h1 className="mb-6 font-display text-4xl font-bold md:text-5xl">{title}</h1>
      {children}
    </main>
    <SiteFooter />
  </div>;
}

function EventTime({ event }: { event: Occurrence }) {
  return <span>{eventDateLabel(event.event_date)} · {eventTimeLabel(event.start_time)}
    {event.end_time ? ` – ${eventTimeLabel(event.end_time)}` : ""} CT</span>;
}

export function EventCard({ event }: { event: Occurrence }) {
  return <article className="rounded-2xl border border-border bg-card p-5">
    <p className="text-sm font-semibold text-primary">{event.category}</p>
    <h2 className="mt-1 text-lg font-bold"><Link className="hover:underline" to={occurrencePath(event)}>{event.title}</Link></h2>
    <p className="mt-3 flex gap-2 text-sm"><CalendarDays size={17} className="shrink-0" /><EventTime event={event} /></p>
    <a className="mt-2 flex gap-2 text-sm text-muted-foreground hover:underline" href={directionsUrl(event)} target="_blank" rel="noreferrer">
      <MapPin size={17} className="shrink-0" />{event.venue} · {event.city}
    </a>
  </article>;
}

const landing = {
  markets: { title: "Markets", description: "Farmers, makers, and seasonal markets in Greater Green Bay." },
  events: { title: "Local events", description: "Find concerts, Packers games, tailgates, crawls, and food truck pop-ups." },
  today: { title: "Today in Greater Green Bay", description: "See what is scheduled today and over the next seven days. All times are Central." },
} as const;

export default function Discovery({ mode }: { mode: keyof typeof landing }) {
  const { title, description } = landing[mode];
  const [searchParams, setSearchParams] = useSearchParams();
  const [city, setCity] = useState("");
  const [category, setCategory] = useState("");
  const period = searchParams.get("period") ?? (mode === "today" ? "today" : "upcoming");
  const past = period === "past";
  const events = useDiscovery(undefined, past);
  const now = chicagoNow();
  useSEO({ title: `${title} | FoodXMobile`, description, canonical: `https://foodxmobile.com/${mode}` });

  const cityOptions = [...new Set((events.data ?? [])
    .filter((event) => mode !== "markets" || event.category === "Market")
    .map((event) => event.city))].sort();
  const visible = (events.data ?? []).filter((event) => {
    if (mode === "markets" && event.category !== "Market") return false;
    if (city && city !== event.city) return false;
    if (category && category !== event.category) return false;
    if (past) return occurrenceEnded(event, now);
    if (occurrenceEnded(event, now)) return false;
    if (period === "today") return event.event_date === now.date;
    if (period === "week") return event.event_date <= offsetDate(now.date, 6);
    return true;
  });

  return <Page title={title}>
    <p className="mb-5 max-w-2xl text-muted-foreground">{description}</p>
    <div className="mb-6 flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 text-sm">When
        <select className="rounded-lg border bg-background p-2" value={period} onChange={(e) => setSearchParams({ period: e.target.value })}>
          <option value="today">Today</option><option value="week">Next 7 days</option>
          <option value="upcoming">Upcoming</option><option value="past">Past events</option>
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm">City
        <select className="rounded-lg border bg-background p-2" value={city} onChange={(e) => setCity(e.target.value)}>
          <option value="">All cities</option>{cityOptions.map((value) => <option key={value}>{value}</option>)}
        </select>
      </label>
      {mode !== "markets" && <label className="flex items-center gap-2 text-sm">Category
        <select className="rounded-lg border bg-background p-2" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>{eventCategories.map((value) => <option key={value}>{value}</option>)}
        </select>
      </label>}
      <Link className="text-sm font-medium underline" to="/calendar">Calendar</Link>
      <Link className="text-sm font-medium underline" to="/map">Map</Link>
    </div>
    {events.isLoading && <p role="status">Loading events…</p>}
    {events.isError && <p role="alert">Events could not load. <button className="underline" onClick={() => events.refetch()}>Retry</button></p>}
    {events.isSuccess && visible.length === 0 && <p>No events match these filters.</p>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{visible.map((event) => <EventCard key={event.id} event={event} />)}</div>
  </Page>;
}

export function EventDetail() {
  const { seriesSlug, id } = useParams();
  const query = useDiscovery(id);
  const event = query.data?.find((row) => row.series_slug === seriesSlug);
  useSEO({
    title: event ? `${event.title} | FoodXMobile` : "Local event | FoodXMobile",
    description: event ? `${event.title} at ${event.venue} in ${event.city} on ${eventDateLabel(event.event_date)}.` : "Local event details",
  });
  if (query.isLoading) return <Page title="Loading event…"><p role="status">Checking the public schedule.</p></Page>;
  if (query.isError) return <Page title="Event unavailable"><p role="alert">The event could not load.</p></Page>;
  if (!event) return <Page title="Event unavailable"><Link className="underline" to="/events">Browse events</Link></Page>;
  return <Page title={event.title}>
    <div className="max-w-xl space-y-4 rounded-2xl border bg-card p-6">
      {event.status === "cancelled" && <p className="font-semibold text-destructive">Cancelled</p>}
      <p><EventTime event={event} /></p>
      <p>{event.venue}<br />{event.address}, {event.city}, WI</p>
      <p className="text-sm text-muted-foreground">Organizer: {event.organizer} · Source checked {eventDateLabel(event.checked_on)}</p>
      <div className="flex flex-wrap gap-3">
        <Button asChild><a href={event.source_url} target="_blank" rel="noreferrer">Organizer details</a></Button>
        <Button asChild variant="outline"><a href={directionsUrl(event)} target="_blank" rel="noreferrer">Directions</a></Button>
      </div>
    </div>
  </Page>;
}

export function Vendors() {
  useSEO({ title: "Local vendors | FoodXMobile", description: "Browse Green Bay and De Pere food trucks and local market vendors." });
  const vendors = useQueryVendors();
  return <Page title="Local vendors">
    <p className="mb-5 text-muted-foreground">Browse local makers, food trucks, and market vendors.</p>
    {vendors.isLoading && <p role="status">Loading vendors…</p>}
    {vendors.isError && <p role="alert">The vendor directory could not load.</p>}
    {vendors.isSuccess && !vendors.data.length && <p>No verified vendor listings are published yet.</p>}
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {vendors.data?.map((vendor) => <li key={vendor.id} className="rounded-2xl border bg-card p-5">
        <Link className="font-semibold hover:underline" to={`/food-trucks/${vendor.slug}`}>{vendor.name}</Link>
        <p className="text-sm text-muted-foreground">{[vendor.cuisine, vendor.city].filter(Boolean).join(" · ")}</p>
      </li>)}
    </ul>
  </Page>;
}

export function DiscoveryMap() {
  useSEO({ title: "Local events map | FoodXMobile", description: "Map Green Bay and De Pere events by date and venue." });
  return <div className="min-h-screen bg-background"><SiteHeader /><main className="pt-16"><LiveDiscoveryMap /></main><SiteFooter /></div>;
}
