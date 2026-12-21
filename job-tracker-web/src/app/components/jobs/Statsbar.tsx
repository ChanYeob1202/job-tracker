"use client";
import { useMemo } from "react";
import type { ReactNode } from "react";
import { Job } from "@/types/job";
import { LuFileText, LuMessageSquare, LuCircleX, LuPartyPopper } from "react-icons/lu";

type StatsbarProps = {
    apps: Job[];
};

type Stat = {
    label: string;
    value: string | number;
    percent: number;
    icon: ReactNode;
    iconClass?: string;
    detail?: string;
};

// Turns a Date into "YYYY-MM-DD" using the BROWSER's local clock
// (getFullYear/getMonth/getDate are local; toISOString() would be UTC).
// That's the same format applied_at is stored in, so we can compare strings.
function toLocalYMD(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

// Today plus this week's Monday and Sunday, all as local "YYYY-MM-DD".
function getDateRange() {
    const now = new Date();
    // getDay(): Sun=0, Mon=1 ... Sat=6. Days since Monday: Mon→0 ... Sun→6.
    const daysSinceMonday = (now.getDay() + 6) % 7;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysSinceMonday);
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    return { today: toLocalYMD(now), weekStart: toLocalYMD(monday), weekEnd: toLocalYMD(sunday) };
}

function Statsbar({ apps }: StatsbarProps) {
    const stats = useMemo<Stat[]>(() => {
        const total = apps.length;
        const interviewing = apps.filter((a) => a.status.includes("interview")).length;
        const offers = apps.filter((a) => a.status === "offer").length;
        const rejected = apps.filter((a) => a.status === "rejected").length

        // "YYYY-MM-DD" strings sort like dates, so plain >= / <= works.
        const { today, weekStart, weekEnd } = getDateRange();
        const appliedDays = apps.map((a) => a.applied_at?.slice(0, 10)).filter(Boolean) as string[];
        const appliedToday = appliedDays.filter((d) => d === today).length;
        const appliedThisWeek = appliedDays.filter((d) => d >= weekStart && d <= weekEnd).length;
        // share of all applications; guard against dividing by 0 when there are no jobs yet
        const pct = (count: number) => (total === 0 ? 0 : Math.round((count / total) * 100));

        return [
            { icon: <LuFileText />, label: "Applied", value: total, percent: pct(total), iconClass: "bg-brand-50 text-brand-500", detail: `Today ${appliedToday} · This week ${appliedThisWeek}` },
            { icon: <LuMessageSquare />, label: "Interviewing", value: interviewing, percent: pct(interviewing), iconClass: "bg-violet-50 text-violet-500" },
            { icon: <LuPartyPopper />, label: "Offers", value: offers, percent: pct(offers), iconClass: "bg-emerald-50 text-emerald-500" },
           { icon: <LuCircleX />, label: "Rejected", value: rejected, percent: pct(rejected), iconClass: "bg-rose-50 text-rose-500" }

        ];
    }, [apps]);

    return (
        <div className="mt-2 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {stats.map((stat) => (
                <div
                    key={stat.label}
                    className="flex items-center gap-3 rounded-xl border border-gray-100 bg-white px-4 py-3 shadow-sm sm:px-6 sm:py-4 overflow-hidden"
                >
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg ${stat.iconClass ?? "bg-gray-50 text-gray-400"}`}>
                        {stat.icon}
                    </span>
                    <span className="flex flex-col">
                        <span className="text-xs text-gray-400">{stat.label}</span>
                        <span className="flex items-baseline gap-2">
                            <span className="text-2xl font-semibold tracking-tight text-gray-800">
                                {stat.value}
                            </span>
                            <span className="text-xs font-medium text-gray-400">{stat.percent}%</span>
                        </span>
                        {stat.detail && (
                            <span className="text-xs text-gray-500">{stat.detail}</span>
                        )}
                    </span>
                </div>
            ))}
        </div>
    );
}

export default Statsbar;
