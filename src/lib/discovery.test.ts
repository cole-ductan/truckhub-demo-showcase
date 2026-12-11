import fs from "node:fs";
import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import { chicagoNow, occurrenceDraft, occurrenceEnded, offsetDate } from "./discovery";

describe("Chicago event dates", () => {
  it("keeps a late local event upcoming even after UTC midnight", () => {
    const now = chicagoNow(new Date("2026-12-12T01:00:00Z"));
    expect(now).toEqual({ date: "2026-12-11", time: "19:00" });
    const event = { event_date: "2026-12-11", end_time: "21:00:00" };
    expect(occurrenceEnded(event, now)).toBe(false);
    expect(occurrenceEnded(event, { ...now, time: "21:00" })).toBe(true);
  });

  it("advances a date across daylight saving without shifting the day", () => {
    expect(offsetDate("2027-03-13", 2)).toBe("2027-03-15");
    expect(chicagoNow(new Date("2027-03-14T08:00:00Z")).time).toBe("03:00");
  });
});

describe("event intake", () => {
  const csv = fs.readFileSync("docs/discovery/green-bay-winter-occurrences.csv", "utf8");
  const file = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: "greedy" });

  it("accepts the staged batch and keeps same-day show times distinct", () => {
    expect(file.errors).toEqual([]);
    const rows = file.data.map((item) => occurrenceDraft.parse(item));
    expect(new Set(rows.map((row) => [row.title, row.event_date, row.start_time, row.venue].join(" "))).size).toBe(rows.length);
    expect(rows.filter((row) => row.series_slug === "a-franks-christmas" && row.event_date === "2026-12-12")).toHaveLength(2);
  });

  it("rejects bad dates, partial coordinates and non-HTTPS URLs", () => {
    const sample = file.data[0];
    for (const update of [{ event_date: "2026-02-30" }, { latitude: "", longitude: "-88" }, { source_url: "http://example.com" }]) {
      expect(occurrenceDraft.safeParse({ ...sample, ...update }).success).toBe(false);
    }
  });
});
