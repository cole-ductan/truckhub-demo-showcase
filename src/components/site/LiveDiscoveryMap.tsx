import { useEffect, useMemo, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Link } from "react-router-dom";
import { useDiscovery } from "@/hooks/useDiscovery";
import { chicagoNow, eventDateLabel, eventTimeLabel, occurrenceEnded, occurrencePath, offsetDate } from "@/lib/discovery";
import { applyCartoonStyle } from "@/lib/cartoonMapStyle";
import {
  renderPinElement, categorizeEvent, categorizeBusiness,
  CATEGORY_LABEL, LegendDot, type PinCategory,
} from "@/lib/mapPinIcons";

declare global {
  interface Window { maplibregl?: any; }
}

type TruckPin = {
  id: string; name: string; slug: string; emoji: string | null; cuisine: string | null;
  status: "open" | "soon" | "closed"; today_location: string | null; today_hours: string | null;
  today_latitude: number; today_longitude: number;
  hero_image_url: string | null; logo_url: string | null;
};

type EventPin = {
  id: string; title: string; tag: string | null; location: string | null; start_time: string | null;
  end_time: string | null; event_date: string | null; latitude: number; longitude: number;
  href?: string;
  businesses?: { name?: string; slug?: string; emoji?: string | null; hero_image_url?: string | null; logo_url?: string | null } | null;
};

type Filter = "all" | "open" | "trucks" | "events";
const GREEN_BAY_CENTER: [number, number] = [-88.0198, 44.5133];
const styleUrl = (key: string) => `https://api.maptiler.com/maps/streets-v2/style.json?key=${encodeURIComponent(key)}`;
const clean = (v?: string | null) => (v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ?? c));

export function LiveDiscoveryMap({ compact = false }: { compact?: boolean } = {}) {
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [trucks, setTrucks] = useState<TruckPin[]>([]);
  const [ownerEvents, setOwnerEvents] = useState<EventPin[]>([]);
  const discovery = useDiscovery();
  const [filter, setFilter] = useState<Filter>("all");
  const [loading, setLoading] = useState(true);
  const [mapReady, setMapReady] = useState(false);
  const key = import.meta.env.VITE_MAPTILER_KEY as string | undefined;
  const [mapError, setMapError] = useState(false);
  const [dateFilter, setDateFilter] = useState("");

  useEffect(() => {
    (async () => {
      const [{ data: businessRows }, { data: eventRows }] = await Promise.all([
        (supabase as any).from("businesses")
          .select("id,name,slug,emoji,cuisine,status,today_location,today_hours,today_latitude,today_longitude,hero_image_url,logo_url")
          .eq("is_published", true).eq("is_demo", false).not("today_latitude", "is", null).not("today_longitude", "is", null),
        (supabase as any).from("business_events")
          .select("id,title,tag,location,start_time,end_time,event_date,latitude,longitude,businesses!inner(name,slug,emoji,hero_image_url,logo_url)")
          .eq("is_public", true).eq("businesses.is_demo", false).eq("businesses.is_published", true)
          .gte("event_date", chicagoNow().date).lte("event_date", offsetDate(chicagoNow().date, 180)).not("latitude", "is", null).not("longitude", "is", null),
      ]);
      setTrucks((businessRows ?? []) as TruckPin[]);
      setOwnerEvents((eventRows ?? []) as EventPin[]);
      setLoading(false);
    })();
  }, []);

  const filteredTrucks = useMemo(() => filter === "events" ? [] : trucks.filter((t) => filter !== "open" || t.status === "open"), [filter, trucks]);
  const filteredEvents = useMemo(() => {
    if (filter === "trucks" || filter === "open") return [];
    const end = offsetDate(chicagoNow().date, 6);
    const verified = (discovery.data ?? []).filter((event) => {
      const matchesDate = dateFilter ? event.event_date === dateFilter : event.event_date <= end;
      return matchesDate && !occurrenceEnded(event);
    });
    const eventPins = verified.flatMap((event): EventPin[] => {
      if (event.latitude === null || event.longitude === null) return [];
      return [{
        id: event.id, title: event.title, tag: event.category, location: event.venue,
        event_date: event.event_date, start_time: eventTimeLabel(event.start_time),
        end_time: event.end_time ? eventTimeLabel(event.end_time) : null,
        latitude: event.latitude, longitude: event.longitude, href: occurrencePath(event),
      }];
    });
    return [...eventPins, ...ownerEvents.filter((event) => dateFilter ? event.event_date === dateFilter : event.event_date && event.event_date <= end)];
  }, [discovery.data, discovery.dataUpdatedAt, dateFilter, filter, ownerEvents]);

  useEffect(() => {
    if (!key || !containerRef.current || mapRef.current) return;
    if (!window.maplibregl) { setMapError(true); return; }
    let map;
    try {
      map = new window.maplibregl.Map({
        container: containerRef.current,
        style: styleUrl(key),
        center: GREEN_BAY_CENTER,
        zoom: 11.5,
      });
    } catch {
      setMapError(true);
      return;
    }
    map.addControl(new window.maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("error", () => { if (!map.loaded() && !map.isStyleLoaded()) setMapError(true); });
    map.on("load", () => {
      setMapError(false);
      try { applyCartoonStyle(map); } catch (e) { console.warn("cartoon style failed", e); }
      setMapReady(true);
    });
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; setMapReady(false); };
  }, [key]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !window.maplibregl) return;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];
    const bounds = new window.maplibregl.LngLatBounds();

    filteredTrucks.forEach((t) => {
      const category = categorizeBusiness({ cuisine: t.cuisine });
      const photo = t.hero_image_url || t.logo_url;
      const photoHtml = photo ? `<img src="${clean(photo)}" alt="${clean(t.name)}" style="display:block;width:100%;height:110px;object-fit:cover;border-radius:10px;margin-bottom:8px"/>` : "";
      const popup = new window.maplibregl.Popup({ offset: 22, closeButton: false }).setHTML(`<div style="min-width:220px;max-width:240px">${photoHtml}<strong>${clean(t.emoji)} ${clean(t.name)}</strong><div style="margin-top:5px;font-size:12px">${clean(t.cuisine)}</div><div style="margin-top:5px;font-size:12px">${clean(t.today_location)}${t.today_hours ? ` · ${clean(t.today_hours)}` : ""}</div><a href="/food-trucks/${clean(t.slug)}" style="display:inline-block;margin-top:9px;color:#ea580c;font-weight:700;font-size:12px">View listing →</a></div>`);
      const el = renderPinElement(category, { status: t.status });
      const marker = new window.maplibregl.Marker({ element: el, anchor: "bottom" })
        .setLngLat([t.today_longitude, t.today_latitude]).setPopup(popup).addTo(map);
      el.addEventListener("mouseenter", () => { if (!popup.isOpen()) marker.togglePopup(); });
      el.addEventListener("mouseleave", () => { setTimeout(() => { if (popup.isOpen() && !el.matches(":hover")) marker.togglePopup(); }, 120); });
      markersRef.current.push(marker); bounds.extend([t.today_longitude, t.today_latitude]);
    });

    const byVenue = new Map<string, EventPin[]>();
    filteredEvents.forEach((event) => {
      const position = `${event.latitude},${event.longitude}`;
      const entries = byVenue.get(position) ?? [];
      entries.push(event);
      byVenue.set(position, entries);
    });
    byVenue.forEach((venueEvents) => {
      const first = venueEvents[0];
      const category = categorizeEvent(first.tag);
      const details = venueEvents.map((event) => {
        const href = event.href ?? (event.businesses?.slug ? `/food-trucks/${event.businesses.slug}` : "");
        const title = href ? `<a href="${clean(href)}" style="font-weight:700;text-decoration:underline">${clean(event.title)}</a>` : clean(event.title);
        const day = event.event_date ? eventDateLabel(event.event_date) : "";
        return `<li style="margin-top:8px">${title}<br/>${clean(day)} ${clean(event.start_time)}</li>`;
      }).join("");
      const popup = new window.maplibregl.Popup({ offset: 22 }).setHTML(
        `<div style="min-width:210px;max-width:260px;max-height:220px;overflow:auto"><strong>${clean(first.location ?? CATEGORY_LABEL[category])}</strong><ul>${details}</ul></div>`,
      );
      const el = renderPinElement(category);
      const marker = new window.maplibregl.Marker({ element: el, anchor: "bottom" })
        .setLngLat([first.longitude, first.latitude]).setPopup(popup).addTo(map);
      markersRef.current.push(marker);
      bounds.extend([first.longitude, first.latitude]);
    });

    if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 70, maxZoom: 13.5, duration: 600 });
  }, [filteredTrucks, filteredEvents, mapReady]);

  const filters: Array<{ id: Filter; label: string }> = [
    { id: "all", label: "All nearby" }, { id: "open", label: "Open now" },
    { id: "trucks", label: "Food trucks" }, { id: "events", label: "Events" },
  ];

  const legendCategories: PinCategory[] = [
    "truck", "market", "event", "concert", "workshop", "pub_crawl", "wine_walk", "featured",
  ];

  const fallback = <div className="absolute inset-0 grid place-items-center bg-gradient-warm p-8 text-center">
    <div>
      <h3 className="font-display text-2xl font-bold">Browse nearby events</h3>
      <Link className="mt-3 inline-block underline" to="/today?period=week">See this week’s events and directions</Link>
    </div>
  </div>;

  if (compact) {
    return (
      <div id="discovery-map" className="relative scroll-mt-24 overflow-hidden rounded-[2rem] border border-border bg-card shadow-lift">
        <div ref={containerRef} className="h-[420px] w-full md:h-[520px]" />
        {(!key || mapError) && fallback}
        {loading && key && !mapError && <div className="absolute inset-0 grid place-items-center bg-card/70 text-sm text-muted-foreground backdrop-blur-sm">Loading nearby trucks and events…</div>}
      </div>
    );
  }

  return (
    <section className="bg-cream-deep py-20 md:py-24">
      <div className="container-tight">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-primary">Live local map</p>
            <h2 className="mt-3 font-display text-4xl font-bold md:text-5xl">What is happening nearby this week?</h2>
            <p className="mt-3 max-w-2xl text-muted-foreground">Default view covers the next seven days. Choose a date to see verified events scheduled for that day.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm">Event date
              <input className="rounded-lg border bg-background p-2" type="date" value={dateFilter}
                min={chicagoNow().date} max={offsetDate(chicagoNow().date, 180)} onChange={(event) => setDateFilter(event.target.value)} />
            </label>
            {filters.map((f) => <button key={f.id} onClick={() => setFilter(f.id)} className={`rounded-full border px-3.5 py-2 text-xs font-semibold transition ${filter === f.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground/75 hover:border-primary/40"}`}>{f.label}</button>)}
          </div>
        </div>

        <div className="relative mt-8 overflow-hidden rounded-[2rem] border border-border bg-card shadow-lift">
          <div ref={containerRef} className="h-[460px] w-full md:h-[620px]" />
          {(!key || mapError) && fallback}
          {loading && key && !mapError && <div className="absolute inset-0 grid place-items-center bg-card/70 text-sm text-muted-foreground backdrop-blur-sm">Loading nearby trucks and events…</div>}
          <div className="pointer-events-none absolute bottom-4 left-4 right-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-background/92 px-3 py-2 text-xs shadow-soft backdrop-blur md:right-auto">
            {legendCategories.map((c) => (
              <span key={c} className="inline-flex items-center gap-1.5">
                <LegendDot category={c} />
                <span className="font-medium text-foreground/80">{CATEGORY_LABEL[c]}</span>
              </span>
            ))}
            <span className="ml-auto inline-flex items-center gap-1.5 text-muted-foreground">
              <MapPin className="h-3.5 w-3.5" /> Northeast Wisconsin
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
