"use client"
import { useState, useRef, useEffect, Dispatch, SetStateAction, useOptimistic} from "react"
import type { Job } from "@/types/job"
import { IoIosCheckmark } from "react-icons/io";

import { HiOutlineDotsHorizontal } from "react-icons/hi";
import { LuPencil, LuTrash2 } from "react-icons/lu";
import { followUpInfo, formatDueDate, type DueStatus } from "@/lib/followUp";
import { apiFetch } from "@/lib/api";
import CompanyAvatar from "./CompanyAvatar";

type FollowUpCardProps = {
  row: Job
  info: ReturnType<typeof followUpInfo>
  setEditorJob: Dispatch<SetStateAction<Job | "new" | null>>;
  setViewOpen: Dispatch<SetStateAction<boolean>>;
  id: string;
  updateField: (id: string, field: keyof Job, nameValue: string) => Promise<void>
}

// same colors as before, now as a pill (light background + colored text)
const dueStatusColor: Record<DueStatus, string> = {
  upcoming: "bg-gray-100 text-gray-500",
  today: "bg-amber-50 text-amber-500 font-semibold",
  overdue: "bg-red-50 text-red-500 font-semibold",
};


function FollowUpCard({ row, info, setEditorJob, setViewOpen, updateField, id }: FollowUpCardProps) {
  const [ optimisticFollowedUpDate, setOptimisticFollowedUpDate ] = useOptimistic(row.last_followed_up_at);
  const [settingOpen, setSettingOpen] = useState(false);
  const optionRef = useRef<HTMLDivElement>(null);
  const currentDate = new Date();
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (optionRef && !optionRef.current?.contains(event.target as Node)) {
        setSettingOpen(false);
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (optionRef && event.key === "Escape") {
        setSettingOpen(false);
      }
    }
    //listen for clicks on the entire page
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [])

  const handleFollowedUp = () => {
    updateField(id, "last_followed_up_at", currentDate.toISOString());
    setSettingOpen(false);
    // TODO: implement optimistic update
  }

  const settingOptions = [
    {
      label: "Edit job",
      icon: LuPencil,
      textColor: "hover:text-brand-500",
      event: () => {
        setEditorJob(row)
        setSettingOpen(false);
      },
    },
    {
      label: "Mark as followed up",
      icon: IoIosCheckmark,
      textColor: "hover:text-green-500",
      event: () => {
        handleFollowedUp();
          /*   
          TODO: updateField mark as followed up -> followed up means you sent an email -> status? change it to waiting. ? 
          */
      },
    },
    {
      label: "Delete",
      icon: LuTrash2,
      textColor: "hover:text-red-400",
      event: () => {
        setSettingOpen(false)
      }
    },
  ]

  return (
    <li className="flex items-center gap-3 py-3">
      <CompanyAvatar company={info.company} size="sm" />

      {/* mobile: stacked. md+: company | role | due pill in columns */}
      <div className="min-w-0 flex-1 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-center md:gap-4">
        <p className="truncate text-sm font-semibold text-gray-800">{info.company}</p>
        <p className="truncate text-sm text-gray-500">{row.role}</p>
        <span
          title={formatDueDate(info.dueDate)}
          className={`mt-1 md:mt-0 inline-block w-fit rounded-md px-2 py-0.5 text-xs ${dueStatusColor[info.dueStatus]}`}
        >
          {info.dueLabel}
        </span>
      </div>

      <button
        type="button"
        onClick={() => setEditorJob(row)}
        className="shrink-0 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 transition"
      >
        View job
      </button>

      <div className="relative shrink-0" ref={optionRef}>
        <HiOutlineDotsHorizontal
          className="hover:cursor-pointer text-gray-500"
          onClick={() => { setSettingOpen((prev => !prev)) }}
        />
        {settingOpen ?
          (
            <ul className="absolute right-0 top-full z-10 w-max rounded-lg bg-white px-2 py-1 border border-gray-200">
              {settingOptions.map((opt, idx) => (
                <li
                  key={idx}
                  onClick={opt.event}
                  className={`m-1 flex items-center gap-1.5 text-xs transition-all duration-200 hover:cursor-pointer hover:font-semibold ${opt.textColor}`}
                >
                  <opt.icon className="text-sm" />
                  {opt.label}
                </li>
              ))}
            </ul>
          )
          : ""}
      </div>
    </li>
  )
}

export default FollowUpCard
