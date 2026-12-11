import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Papa from "papaparse";
import { Button } from "@/components/ui/button";
import { discoveryTable } from "@/hooks/useDiscovery";
import { chicagoNow, eventCategories, occurrenceDraft, eventDateLabel, eventTimeLabel, offsetDate, type Occurrence, type OccurrenceDraft } from "@/lib/discovery";

export default function AdminDiscovery() {
  const client = useQueryClient();
  const [upload, setUpload] = useState<OccurrenceDraft[]>([]);
  const [fileError, setFileError] = useState("");
  const [editing, setEditing] = useState<Occurrence | null>(null);
  const [editError, setEditError] = useState("");
  const [status, setStatus] = useState<Occurrence["status"]>("draft");
  const queueKey = ["admin-discovery", status];
  const queue = useQuery({
    queryKey: queueKey,
    queryFn: async (): Promise<Occurrence[]> => {
      const { data, error } = await discoveryTable().select("*").eq("status", status).order("event_date").order("start_time");
      if (error) throw error;
      return (data ?? []) as Occurrence[];
    },
  });

  function refresh() {
    client.invalidateQueries({ queryKey: ["admin-discovery"] });
    client.invalidateQueries({ queryKey: ["public-discovery"] });
  }

  const stage = useMutation({
    mutationFn: async (rows: OccurrenceDraft[]) => {
      const { error } = await discoveryTable().insert(rows as never[]);
      if (error?.code === "23505") throw new Error("A duplicate date, time, title, and venue already exists. Remove duplicates from the CSV and retry.");
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { setUpload([]); refresh(); },
  });

  const review = useMutation({
    mutationFn: async ({ event, next }: { event: Occurrence; next: Occurrence["status"] }) => {
      const publishedAt = next === "published" ? new Date().toISOString() : event.published_at;
      const { data, error } = await discoveryTable()
        .update({ status: next, published_at: next === "draft" ? null : publishedAt } as never)
        .eq("id", event.id).eq("status", event.status).select("id").maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error("The listing changed. Refresh the queue and retry.");
    },
    onSettled: refresh,
  });

  const correction = useMutation({
    mutationFn: async ({ id, row }: { id: string; row: OccurrenceDraft }) => {
      const { data, error } = await discoveryTable().update(row as never)
        .eq("id", id).eq("status", "draft").select("id").maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error("The listing changed. Refresh the queue and retry.");
    },
    onSuccess: () => { setEditing(null); refresh(); },
  });

  function saveCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const row = occurrenceDraft.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!row.success) {
      const issue = row.error.issues[0];
      setEditError(`${issue.path.join(".")}: ${issue.message}`);
      return;
    }
    setEditError("");
    correction.mutate({ id: editing.id, row: row.data });
  }

  async function loadFile(file: File) {
    setUpload([]);
    setFileError("");
    stage.reset();
    if (file.size > 1_000_000) { setFileError("Choose a CSV under 1 MB."); return; }
    try {
      const parsed = Papa.parse<Record<string, string>>(await file.text(), { header: true, skipEmptyLines: "greedy" });
      if (parsed.errors.length) throw new Error(parsed.errors[0].message);
      if (parsed.data.length < 1 || parsed.data.length > 250) throw new Error("Upload 1 to 250 events at a time.");
      const rows = parsed.data.map((row, index) => {
        const result = occurrenceDraft.safeParse(row);
        if (!result.success) {
          const issue = result.error.issues[0];
          throw new Error(`CSV row ${index + 2}, ${issue.path.join(".")}: ${issue.message}`);
        }
        return result.data;
      });
      setUpload(rows);
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "Could not read the CSV.");
    }
  }

  return <div className="space-y-6">
    <div>
      <h1 className="font-display text-3xl font-bold">Event publication queue</h1>
      <p className="mt-1 text-muted-foreground">Stage reviewed event occurrences and check their source before publishing.</p>
    </div>
    <section className="space-y-3 rounded-2xl border bg-card p-5">
      <h2 className="font-semibold">Stage event CSV</h2>
      <input aria-label="Event CSV" type="file" accept=".csv,text/csv" onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) void loadFile(file);
        event.target.value = "";
      }} />
      {fileError && <p role="alert">{fileError}</p>}
      {upload.length > 0 && <Button disabled={stage.isPending} onClick={() => stage.mutate(upload)}>Stage {upload.length} drafts</Button>}
      {stage.isSuccess && <p role="status">Drafts staged.</p>}
      {stage.isError && <p role="alert">{stage.error.message}</p>}
    </section>
    {editing && <form key={editing.id} className="space-y-4 rounded-2xl border bg-card p-5" onSubmit={saveCorrection}>
      <h2 className="font-semibold">Edit draft</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {([
          ["title", "Event title", "text"], ["series_slug", "Series slug", "text"],
          ["event_date", "Date", "date"], ["start_time", "Start time (CT)", "time"], ["end_time", "End time (CT)", "time"],
          ["venue", "Venue", "text"], ["address", "Street address", "text"], ["city", "City", "text"],
          ["latitude", "Latitude", "text"], ["longitude", "Longitude", "text"],
          ["organizer", "Organizer", "text"], ["source_url", "Source URL", "url"], ["checked_on", "Date checked", "date"],
        ] as const).map(([key, label, type]) => {
          const value = editing[key] ?? "";
          return <label key={key} className="grid gap-1 text-sm">{label}
            <input name={key} type={type} className="rounded border bg-background p-2"
              defaultValue={type === "time" ? String(value).slice(0, 5) : value} />
          </label>;
        })}
        <label className="grid gap-1 text-sm">Category
          <select name="category" className="rounded border bg-background p-2" defaultValue={editing.category}>
            {eventCategories.map((category) => <option key={category}>{category}</option>)}
          </select>
        </label>
      </div>
      {(editError || correction.isError) && <p role="alert">{editError || correction.error?.message}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={correction.isPending}>Save draft</Button>
        <Button variant="outline" type="button" disabled={correction.isPending} onClick={() => setEditing(null)}>Close</Button>
      </div>
    </form>}
    <div className="flex gap-2" aria-label="Publication status">
      {(["draft", "published", "cancelled"] as const).map((value) => <Button key={value} variant={status === value ? "default" : "outline"}
        aria-pressed={status === value} onClick={() => setStatus(value)} className="capitalize">{value}</Button>)}
    </div>
    {queue.isLoading && <p role="status">Loading occurrences…</p>}
    {queue.isError && <p role="alert">The queue could not load. <button className="underline" onClick={() => queue.refetch()}>Retry</button></p>}
    {review.isError && <p role="alert">{review.error.message}</p>}
    {queue.isSuccess && !queue.data.length && <p>No {status} occurrences.</p>}
    <ul className="divide-y rounded-2xl border bg-card">
      {queue.data?.map((event) => <li key={event.id} className="flex flex-wrap justify-between gap-4 p-4">
        <div>
          <p className="font-semibold">{event.title}</p>
          <p className="text-sm">{eventDateLabel(event.event_date)} · {eventTimeLabel(event.start_time)} · {event.venue} · {event.address}, {event.city}</p>
          <p className="text-sm text-muted-foreground">
            {event.latitude === null ? "Map pin pending · " : ""}{event.checked_on < offsetDate(chicagoNow().date, -14) ? "Recheck source · " : ""}Checked {eventDateLabel(event.checked_on)} ·{" "}
            <a className="underline" href={event.source_url} target="_blank" rel="noreferrer">Open source</a>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {event.status === "draft" && <Button variant="outline" disabled={correction.isPending} onClick={() => {
            correction.reset();
            setEditError("");
            setEditing(event);
          }}>Edit draft</Button>}
          {event.status !== "published" && <Button disabled={review.isPending || event.latitude === null || editing?.id === event.id} onClick={() => review.mutate({ event, next: "published" })}>Publish</Button>}
          {event.status === "published" && <Button variant="outline" disabled={review.isPending} onClick={() => review.mutate({ event, next: "cancelled" })}>Mark cancelled</Button>}
          {event.status !== "draft" && <Button variant="outline" disabled={review.isPending} onClick={() => review.mutate({ event, next: "draft" })}>Withdraw</Button>}
        </div>
      </li>)}
    </ul>
  </div>;
}
