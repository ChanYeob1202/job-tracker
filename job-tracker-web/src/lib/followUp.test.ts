import { describe, it, expect } from "vitest";
import type { Job } from "@/types/job";
import { followUpInfo, isGhosted, byPromise, DAY_MS } from "./followUp";

const now = Date.UTC(2026, 11, 21);
const daysAgo = (n: number) => new Date(now - n * DAY_MS).toISOString();

const job = (over: Partial<Job>): Job => ({
  id: "1", company: "Acme", status: "applied", source: "", role: null, salary: "",
  notes: null, applied_at: daysAgo(10), status_changed_at: daysAgo(10),
  last_followed_up_at: null, website: "", location: "", is_favorite: false,
  ...over,
});

const item = (j: Job) => ({ row: j, info: followUpInfo(j, now) });

describe("isGhosted", () => {
  it("ghosts an applied job with no news for 21+ days", () => {
    const j = job({ status_changed_at: daysAgo(21) });
    expect(isGhosted(j, followUpInfo(j, now))).toBe(true);
  });
  it("keeps an applied job at 20 days", () => {
    const j = job({ status_changed_at: daysAgo(20) });
    expect(isGhosted(j, followUpInfo(j, now))).toBe(false);
  });
  it("a recent follow-up resets the clock", () => {
    const j = job({ status_changed_at: daysAgo(40), last_followed_up_at: daysAgo(3) });
    expect(isGhosted(j, followUpInfo(j, now))).toBe(false);
  });
  it("never auto-ghosts interviews", () => {
    const j = job({ status: "interview", status_changed_at: daysAgo(60) });
    expect(isGhosted(j, followUpInfo(j, now))).toBe(false);
  });
  it("treats 'no respond' as ghosted", () => {
    const j = job({ status: "no respond" });
    expect(isGhosted(j, followUpInfo(j, now))).toBe(true);
  });
});

describe("byPromise", () => {
  it("orders favorite > interview > applied, then most due", () => {
    const applied = item(job({ id: "a", status_changed_at: daysAgo(16) }));
    const interview = item(job({ id: "i", status: "interview" }));
    const fav = item(job({ id: "f", is_favorite: true }));
    const appliedLater = item(job({ id: "b", status_changed_at: daysAgo(12) }));
    const sorted = [appliedLater, applied, interview, fav].sort(byPromise).map((x) => x.row.id);
    expect(sorted).toEqual(["f", "i", "a", "b"]);
  });
});
