import { z } from "zod";

export const eventCategories = [
  "Market", "Food truck pop-up", "Concert", "Packers game", "Tailgate",
  "Bar crawl", "Wine walk", "Food & drink", "Community",
] as const;

const requiredText = z.string().trim().min(1);
const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (date: string) => {
  const parsed = new Date(date + "T12:00:00Z");
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date;
};
const dateField = z.string().regex(dateOnly).refine(validDate, "Use a real date in YYYY-MM-DD format");
const timeField = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const httpsUrl = z.string().url().refine((value) => new URL(value).protocol === "https:", "Use an HTTPS organizer link");
const coordinate = (min: number, max: number) =>
  z.string().trim().transform((value) => value === "" ? null : Number(value))
    .pipe(z.number().finite().min(min).max(max).nullable());

export const occurrenceDraft = z.object({
  series_slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  title: requiredText,
  category: z.enum(eventCategories),
  event_date: dateField,
  start_time: timeField,
  end_time: timeField.or(z.literal("")).transform((value) => value || null),
  venue: requiredText,
  address: requiredText,
  city: requiredText,
  latitude: coordinate(-90, 90),
  longitude: coordinate(-180, 180),
  organizer: requiredText,
  source_url: httpsUrl,
  checked_on: dateField,
}).superRefine((row, context) => {
  if (row.end_time && row.end_time <= row.start_time) {
    context.addIssue({ code: "custom", path: ["end_time"], message: "End time must follow start time on the same day" });
  }
  if ((row.latitude === null) !== (row.longitude === null)) {
    context.addIssue({ code: "custom", path: ["latitude"], message: "Provide both coordinates or leave both blank" });
  }
});

export type OccurrenceDraft = z.output<typeof occurrenceDraft>;
export type Occurrence = OccurrenceDraft & {
  id: string;
  status: "draft" | "published" | "cancelled";
  published_at: string | null;
};

const chicagoClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Chicago",
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function chicagoNow(now = new Date()) {
  const parts = Object.fromEntries(chicagoClock.formatToParts(now).map(({ type, value }) => [type, value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

export function offsetDate(date: string, days: number) {
  const day = new Date(date + "T12:00:00Z");
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

export function eventDateLabel(date: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC", weekday: "short", month: "short", day: "numeric",
  }).format(new Date(date + "T12:00:00Z"));
}

export function eventTimeLabel(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

export function occurrenceEnded(event: Pick<Occurrence, "event_date" | "end_time">, now = chicagoNow()) {
  return event.event_date < now.date ||
    (event.event_date === now.date && event.end_time !== null && event.end_time.slice(0, 5) <= now.time);
}

export function occurrencePath(event: Pick<Occurrence, "series_slug" | "id">) {
  return `/events/${event.series_slug}/${event.id}`;
}

export function directionsUrl(event: Pick<Occurrence, "venue" | "address" | "city">) {
  const search = [event.venue, event.address, event.city, "WI"].join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(search)}`;
}
