"use client"
import { useState, Dispatch, SetStateAction } from "react"
import type { Job } from "@/types/job"
import {
  followUpInfo, isGhosted, byPromise,
  DAY_MS, FOLLOW_UP_INTERVAL_DAYS, FOLLOW_UP_NOTICE_DAYS, GHOSTED_AFTER_DAYS, TOP_FOLLOW_UPS,
} from "@/lib/followUp";
import FollowUpCard from "./FollowUpCard";

type FollowUpProps = {
  initialRows: Job[]
  jobLoadingStatus: boolean;
  setEditorJob: Dispatch<SetStateAction<Job | "new" | null>>;
  updateField: (id: string, field: keyof Job, nameValue: string) => Promise<void>
}

const queueDate = FOLLOW_UP_NOTICE_DAYS * DAY_MS;

function FollowUp({ initialRows, jobLoadingStatus, setEditorJob, updateField }: FollowUpProps) {
  const [viewOpen, setViewOpen] = useState(false);
  const [ghostedOpen, setGhostedOpen] = useState(false);
  const [currentTime] = useState(() => Date.now());

  const eligibleJobs = initialRows.filter((job) => job.status !== "rejected" && job.status !== "offer");
  const followUpQueue = eligibleJobs.map(row => ({ row, info: followUpInfo(row, currentTime) }))

  // stale "applied" jobs (and ones already marked "no respond") leave the queue
  const ghostedQueue = followUpQueue.filter(item => isGhosted(item.row, item.info));
  const activeQueue = followUpQueue.filter(item => !isGhosted(item.row, item.info));

  // only jobs that are due within FOLLOW_UP_NOTICE_DAYS
  const dueSoonQueue = activeQueue.filter(item => item.info.dueDate - currentTime <= queueDate);

  // most promising first (favorite > interview > applied), then most due
  const sortedQueue = [...dueSoonQueue].sort(byPromise);
  const sortedQueueLength = sortedQueue.length;
  const quickQueue = sortedQueue.slice(0, TOP_FOLLOW_UPS);
  const restQueue = sortedQueue.slice(TOP_FOLLOW_UPS);

  return (
    //여기서 return 해야 할 것은, follow up cards containing compnay name, follow up date, and follow up button.
    <section className="w-full mt-4 rounded-2xl border border-black/5 dark:border-white/10 bg-white dark:bg-gray-900 px-5 py-4">
      {/* header row: title + due count on the left, view all on the right */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex gap-2 items-center">
            <h2 className="font-semibold text-base text-gray-800 dark:text-gray-100">Follow-ups</h2>
            <span className="text-xs px-2 py-0.5 bg-brand-500 rounded-md font-semibold text-white">
              {sortedQueueLength} due
            </span>
          </div>
          <p className="mt-1 font-extralight text-xs text-gray-600 dark:text-gray-400">
            Your top {TOP_FOLLOW_UPS} for today, most promising first. Jobs show up {FOLLOW_UP_NOTICE_DAYS} days before a follow-up is due ({FOLLOW_UP_INTERVAL_DAYS} days after your last update).
          </p>
        </div>
        {restQueue.length > 0 && (
          <button
            type="button"
            onClick={() => setViewOpen((prev) => !prev)}
            className="shrink-0 text-sm font-medium underline underline-offset-4 text-brand-500 hover:opacity-80 transition"
          >
            {viewOpen ? "Show less" : `Show all ${sortedQueueLength}`}
          </button>
        )}
      </div>

      {/* empty state */}
      {!jobLoadingStatus && sortedQueueLength === 0 && (
        <p className="mt-4 rounded-xl bg-black/[0.03] dark:bg-white/[0.03] p-4 text-center text-xs text-gray-500 dark:text-gray-400">
          Nothing due yet. We’ll remind you {FOLLOW_UP_NOTICE_DAYS} days before each follow-up.
        </p>
      )}

      {/* list: top TOP_FOLLOW_UPS rows always visible */}
      <ul className="mt-2 divide-y divide-black/5 dark:divide-white/10">
        {quickQueue.map((queue) => (
          <FollowUpCard
            key={queue.row.id}
            id={queue.row.id}
            row={queue.row}
            info={queue.info}
            setEditorJob={setEditorJob}
            setViewOpen={setViewOpen}
            updateField={updateField}
          />
        ))}
      </ul>
      <div
        className={`grid transition-[grid-template-rows] duration-300 ease-out ${viewOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="overflow-hidden">
          <ul className="divide-y divide-black/5 dark:divide-white/10 border-t border-black/5 dark:border-white/10">
            {restQueue.map((queue) => (
              <FollowUpCard key={queue.row.id} id={queue.row.id} row={queue.row} info={queue.info} setEditorJob={setEditorJob} updateField={updateField} setViewOpen={setViewOpen} />
            ))}
          </ul>
        </div>
      </div>

      {/* ghosted: no reply GHOSTED_AFTER_DAYS+ days after applying — out of the way, but not deleted */}
      {ghostedQueue.length > 0 && (
        <div className="mt-3 border-t border-black/5 dark:border-white/10 pt-3">
          <button
            type="button"
            onClick={() => setGhostedOpen((prev) => !prev)}
            className="text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition"
          >
            {ghostedOpen ? "Hide" : "Show"} ghosted ({ghostedQueue.length}) · no reply in {GHOSTED_AFTER_DAYS / 7}+ weeks
          </button>
          {ghostedOpen && (
            <ul className="mt-2 divide-y divide-black/5 dark:divide-white/10 opacity-60">
              {ghostedQueue.map((queue) => (
                <FollowUpCard key={queue.row.id} id={queue.row.id} row={queue.row} info={queue.info} setEditorJob={setEditorJob} updateField={updateField} setViewOpen={setViewOpen} />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

export default FollowUp
