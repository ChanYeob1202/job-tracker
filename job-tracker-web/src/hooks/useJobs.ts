"use client";
import { useState, useEffect } from "react";
import type { Job } from "@/types/job";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "next/navigation";

export function useJobs() {
  const { user, isLoading: authLoading } = useAuth();

  const [rows, setRows] = useState<Job[] | null>(null);

  const router = useRouter();

  //  fetching rows from API

  const loadJobs = async () => {
    const res = await apiFetch(`/jobs`, { cache: "no-store" });

    if (res?.ok) {
      const data = await res.json();
      setRows(data.rows ?? []);
    } else {
      setRows([]);
    }
  };

  useEffect(() => {
    if (authLoading || !user) return;
    (async () => {
      await loadJobs();
    })();
  }, [user, authLoading]);

  const isLoading = rows === null;

  /*
    TODO: understand the PATCH flow (UI doesn't update until page refresh)

    FLOW, step by step (example: change company to "Oddball"):
      1. EditableCell calls updateField(id, "company", "Oddball")
      2. Browser sends  PATCH /jobs/:id   body = { company: "Oddball" }
      3. Backend (job-tracker-api/src/routes/jobs.ts, PATCH route) runs UPDATE ... RETURNING *
         and sends back the updated job. -> DB is updated ✅ (that's why refresh shows it)
      4. Here: data = await res.json()   <- data is EXACTLY what the backend sent
      5. setRows(...) swaps the old job for the new one -> React re-renders the table

    WHY IT WAS BROKEN (step 4 -> 5):
      - Backend used to send:     res.json(row)          ->  data = {job}   (no "row" key)
      - This code reads:          data.row               ->  undefined
      - { ...r, ...undefined }  = copy of the OLD row  -> nothing changes on screen, no error
      - `as { row: Job }` is only a promise to TypeScript; it does NOT check the real data.

    LATEST STATE: backend now sends  res.json({ row: result.rows[0] })  -> data.row = {job} ✅
      -> Shapes should match now. TEST IT: edit a cell, does it update WITHOUT refresh?

    THE RULE: the key you READ here must match the key the backend SENDS.
      Backend sends              | Frontend reads
      ---------------------------|----------------
      res.json({ row: job })     | data.row
      res.json(job)              | data       (data itself is the job)
      res.json({ rows })  (GET)  | data.rows  (see loadJobs above)

    TO DO WHEN BACK:
      [ ] Test: does the cell update without refresh now? If not, keep going below.
      [ ] Add console.log("PATCH data:", data) after res.json() to SEE the real shape.
      [ ] `if (res)` is true even for 404/500 -> should it be `if (res?.ok)` like loadJobs?
      [ ] router.refresh() only re-runs SERVER components; jobs live in useState here.
          Is it needed at all?
  */
  async function updateField(id: string, field: keyof Job,nameValue: string): Promise<void> {

    const res = await apiFetch(`/jobs/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ [field]: nameValue }),
    });

    if (res) {
      const data = (await res.json()) as { row: Job } ;
      setRows((prev) =>
        (prev ?? []).map((r) => (r.id === id ? { ...r, ...data.row } : r)),
      );
    }
    
    router.refresh();
  }
  return { rows, setRows, loadJobs, isLoading, updateField };
}

  

