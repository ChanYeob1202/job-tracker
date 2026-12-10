"use client"
import { useState, Dispatch, SetStateAction } from "react"
import type { Job } from "@/types/job"
import { followUpInfo, DAY_MS, FOLLOW_UP_INTERVAL_DAYS, FOLLOW_UP_NOTICE_DAYS } from "@/lib/followUp";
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
  const [currentTime] = useState(() => Date.now());

  const eligibleJobs = initialRows.filter((job) => job.status !== "rejected" && job.status !== "offer");
  const followUpQueue = eligibleJobs.map(row => ({ row, info: followUpInfo(row, currentTime) }))
  // this will be queues that has only 14 or less than 14 days to follow up;

  const dueSoonQueue = followUpQueue.filter(row => row.info.dueDate - currentTime <= queueDate);

  // a larger number of milliseconds means a newer (more recent) date
  const sortedQueue = [...dueSoonQueue].sort((a, b) => a.info.daysUntilDueDate - b.info.daysUntilDueDate);
  const sortedQueueLength = sortedQueue.length;
  const quickQueue = sortedQueue.slice(0, 4);
  const restQueue = sortedQueue.slice(4);

  return (
    //여기서 return 해야 할 것은, follow up cards containing compnay name, follow up date, and follow up button.
    <section className="w-full mt-4 rounded-2xl border border-black/5 bg-white px-5 py-4">
      {/* header row: title + due count on the left, view all on the right */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex gap-2 items-center">
            <h2 className="font-semibold text-base text-gray-800">Follow-ups</h2>
            <span className="text-xs px-2 py-0.5 bg-brand-500 rounded-md font-semibold text-white">
              {sortedQueueLength} due
            </span>
          </div>
          <p className="mt-1 font-extralight text-xs text-gray-600">
            Jobs show up here {FOLLOW_UP_NOTICE_DAYS} days before a follow-up is due — {FOLLOW_UP_INTERVAL_DAYS} days after your last update.
          </p>
        </div>
        {restQueue.length > 0 && (
          <button
            type="button"
            onClick={() => setViewOpen((prev) => !prev)}
            className="shrink-0 text-sm font-medium underline underline-offset-4 text-brand-500 hover:opacity-80 transition"
          >
            {viewOpen ? "Show less" : "View all"}
          </button>
        )}
      </div>

      {/* empty state */}
      {!jobLoadingStatus && sortedQueueLength === 0 && (
        <p className="mt-4 rounded-xl bg-black/[0.03] p-4 text-center text-xs text-gray-500">
          Nothing due yet. We’ll remind you {FOLLOW_UP_NOTICE_DAYS} days before each follow-up.
        </p>
      )}

      {/* list: first 4 rows always visible */}
      <ul className="mt-2 divide-y divide-black/5">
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
          <ul className="divide-y divide-black/5 border-t border-black/5">
            {restQueue.map((queue) => (
              <FollowUpCard key={queue.row.id} id={queue.row.id} row={queue.row} info={queue.info} setEditorJob={setEditorJob} updateField={updateField} setViewOpen={setViewOpen} />
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

export default FollowUp
