"use client";
import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { FaBuilding, FaNetworkWired, FaRegCalendar } from "react-icons/fa6";
import { SiCrowdsource } from "react-icons/si";
import { IoIosArrowDropdown } from "react-icons/io";

function LandingPage() {
  const { loginDemo } = useAuth();
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoSlow, setDemoSlow] = useState(false);
  const [demoError, setDemoError] = useState("");

  const handleDemo = async () => {
    setDemoError("");
    setDemoLoading(true);
    setDemoSlow(false);
    // Render's free tier spins the API down after ~15min idle, so the first
    // request cold-starts (~10s). A warm server answers well under 2.5s and
    // never trips this timer; only a real cold start swaps in the "waking up"
    // copy, so the wait reads as expected rather than frozen.
    const slowTimer = setTimeout(() => setDemoSlow(true), 2500);
    try {
      // loginDemo() redirects to "/" on success; on failure it throws.
      await loginDemo();
    } catch (error) {
      if (error instanceof Error) setDemoError(error.message);
      setDemoLoading(false); // only reset on failure — success unmounts this page
      setDemoSlow(false);
    } finally {
      clearTimeout(slowTimer);
    }
  };

  return (
    <div className="flex flex-col">
      {/* Hero — copy on the left, a static preview of the real board on the right.
         Intentionally asymmetric (5/6 split) and left-aligned so it doesn't read
         as a mirror-perfect template. One headline color, one primary action. */}
      <section className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-12 px-6 py-20 lg:grid-cols-[5fr_6fr] lg:gap-14 lg:py-28">
        <div className="text-center lg:text-left">
          <h1 className="text-4xl font-bold leading-[1.05] tracking-tight text-gray-900 dark:text-gray-100 sm:text-5xl lg:text-6xl">
            Every application, in one board.
          </h1>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-gray-600 dark:text-gray-400 lg:mx-0 mx-auto">
            Stop juggling spreadsheets and email threads. Track applications,
            interviews, and offers in one place.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-3 lg:justify-start">
            <button
              type="button"
              onClick={handleDemo}
              disabled={demoLoading}
              className="rounded-lg bg-brand-600 px-5 py-2.5 font-semibold text-white shadow-sm transition hover:cursor-pointer hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {demoLoading ? "Loading…" : "Try the live demo →"}
            </button>
            <Link
              href="/signup"
              className="text-sm font-medium text-gray-500 dark:text-gray-400 underline-offset-4 transition hover:text-gray-900 dark:hover:text-gray-100 hover:underline"
            >
              or sign up
            </Link>
          </div>
          <p className="mt-4 text-sm text-gray-400 dark:text-gray-500">
            No signup required to explore the demo.
          </p>
          {demoSlow && !demoError && (
            <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
              Hang tight — our server is stretching after a nap. Give it a few
              seconds. ☕
            </p>
          )}
          {demoError && (
            <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
              {demoError}
            </p>
          )}
        </div>

        <BoardPreview />
      </section>

      {/* Features — a plain divided row, not boxed cards. Removing the borders
         and shadows drops the "3 equal template cards" tell; a thin divider
         carries the separation instead. */}
      <section className="mx-auto w-full max-w-5xl px-6 pb-24">
        <div className="grid grid-cols-1 gap-y-8 border-t border-gray-100 dark:border-gray-800 pt-10 sm:grid-cols-3 sm:gap-x-0 sm:divide-x sm:divide-gray-100 dark:sm:divide-gray-800">
          <Feature
            title="One board, every status"
            body="Applied, interviewing, offer, rejected — see where each application stands at a glance."
          />
          <Feature
            title="Edit inline"
            body="Update company, role, or status directly in the table. No modals, no friction."
          />
          <Feature
            title="Notes that stick"
            body="Capture interview prep, recruiter contacts, and follow-ups next to each application."
          />
        </div>
      </section>
    </div>
  );
}

/* Static replica of JobTable — same column headers, pill styles, and row
   layout, but with hardcoded rows and no editing. Kept intentionally in sync
   with JobTable's visual language so the landing shows the real product. */
const STATUS_STYLE: Record<string, string> = {
  applied: "bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 ring-1 ring-sky-200 dark:ring-sky-500/30",
  "interview": "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-1 ring-amber-200 dark:ring-amber-500/30",
  offer: "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200 dark:ring-emerald-500/30",
  rejected:  "bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 ring-1 ring-rose-200 dark:ring-rose-500/30",
};

const PREVIEW_COLUMNS = [
  { label: "Company", icon: <FaBuilding /> },
  { label: "Role", icon: <FaNetworkWired /> },
  { label: "Source", icon: <SiCrowdsource /> },
  { label: "Status", icon: <IoIosArrowDropdown /> },
  { label: "Applied Date", icon: <FaRegCalendar /> },
];

const PREVIEW_ROWS = [
  { company: "Stripe", role: "Frontend Engineer", source: "Referral", status: "offer", applied: "May 2" },
  { company: "Notion", role: "Product Engineer", source: "LinkedIn", status: "interview", applied: "May 6" },
  { company: "Linear", role: "Fullstack Engineer", source: "Careers page", status: "applied", applied: "May 9" },
  { company: "Vercel", role: "DX Engineer", source: "Referral", status: "rejected", applied: "May 12" },
];

const thClass =
  "border-b border-gray-100 dark:border-gray-800 px-4 py-2.5 text-left text-xs font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap";
const tdClass =
  "border-b border-gray-100 dark:border-gray-800 px-4 py-2.5 text-sm text-gray-700 dark:text-gray-300 align-middle whitespace-nowrap";

function BoardPreview() {
  return (
    <div
      aria-hidden
      className="overflow-x-auto rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm"
    >
      <table className="w-full min-w-max table-auto border-collapse">
        <thead>
          <tr className="bg-gray-50/70 dark:bg-gray-800/40">
            {PREVIEW_COLUMNS.map(({ label, icon }) => (
              <th key={label} className={thClass}>
                <span className="inline-flex items-center gap-1.5 text-gray-400 dark:text-gray-500">
                  {icon}
                  {label}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {PREVIEW_ROWS.map((row) => (
            <tr key={row.company} className="transition-colors hover:bg-gray-50/60 dark:hover:bg-gray-800/40">
              <td className={`${tdClass} font-medium text-gray-900 dark:text-gray-100`}>{row.company}</td>
              <td className={tdClass}>{row.role}</td>
              <td className={tdClass}>{row.source}</td>
              <td className={tdClass}>
                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[row.status]}`}
                >
                  {row.status}
                </span>
              </td>
              <td className={tdClass}>{row.applied}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Feature({ title, body }: { title: string; body: string }) {
  return (
    <div className="sm:px-8 sm:first:pl-0 sm:last:pr-0">
      <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-gray-500 dark:text-gray-400">{body}</p>
    </div>
  );
}

export default LandingPage;
