"use client"
import { useState } from "react";
import { AnimatePresence } from "framer-motion";
import JobsBoard from "./components/jobs/JobsBoard";
import type { Job } from "@/types/job";
import { useAuth } from "@/context/AuthContext";
import { useJobs }  from "@/hooks/useJobs";
import Spinner from "./components/ui/Spinner";
import LandingPage from "./components/landing/LandingPage";
import JobEditPanel from "./components/jobs/JobEditPanel";
import { LuPlus } from "react-icons/lu";

export default function Page() {
  const { user, isLoading: authLoading } = useAuth();
  const { rows, loadJobs, isLoading: isLoadingJobs, updateField } = useJobs();
  const [editorJob, setEditorJob] = useState<Job | "new" | null>(null);

  // TODO: follow-up update -> follow up mark up as followed up

  // called after a save: close the panel, then re-fetch so the new job appears
  const handleSaved = () => {
    setEditorJob(null);
    loadJobs();
  }

  if (authLoading) return <Spinner size="lg" label="loading" />
  if (!user) return <LandingPage />
  const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

  return (
    <div className="">
      <div className="p-2 sm:p-4">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-widest text-gray-400 dark:text-gray-500">{today}</p>
            <h1 className="mt-1 text-2xl font-semibold text-gray-800 dark:text-gray-100">
              {user.userName}&apos;s applications
            </h1>
          </div>
          <button
            type="button"
            onClick={() => setEditorJob("new")}
            className="inline-flex items-center gap-1.5 whitespace-nowrap px-4 py-2.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium shadow-sm transition hover:cursor-pointer"
          >
            <LuPlus className="text-base" />
            Add job
          </button>
        </div>
        <div>
          <AnimatePresence>
            {
              editorJob === null ?
                null
                :
                <JobEditPanel
                  editorJob={editorJob}
                  setEditorJob={setEditorJob}
                  onSuccess={handleSaved}
                />
            }

          </AnimatePresence>
          <JobsBoard
            initialRows={rows ?? []}
            updateField = { updateField }
            jobLoadingStatus={isLoadingJobs}
            editorJob={editorJob}
            setEditorJob={setEditorJob}
          />
        </div>
      </div>
    </div>
  );
}
