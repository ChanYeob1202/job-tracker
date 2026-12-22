"use client"

import { Dispatch, SetStateAction } from "react";
import { LuSearch } from "react-icons/lu";
import JobFilterBar from "./JobFilterBar";

type ActionBarProps = {
    searchTerm: string;
    setSearchTerm: Dispatch<SetStateAction<string>>;
    setSelectedStatus: Dispatch<SetStateAction<string>>
}

function ActionBar({ searchTerm, setSearchTerm, setSelectedStatus }: ActionBarProps) {
    const handleKeyDown = (evt: React.KeyboardEvent<HTMLInputElement>) => {
        if (evt.key === "Escape") {
            setSearchTerm("");
            evt.preventDefault();
        }
    }

    return (
        <div className="flex flex-row items-center gap-2 sm:gap-3 mb-4">
            {/* Search */}
            <div className="relative">
                <LuSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500 text-sm pointer-events-none" />
                <input
                    type="text"
                    placeholder="Search company or role"
                    aria-label="Search applications"
                    value={searchTerm}
                    className="w-40 sm:w-72 pl-8 pr-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm text-gray-700 dark:text-gray-300 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-200 dark:focus:ring-gray-700 transition"
                    onKeyDown={handleKeyDown}
                    onChange={(e) => setSearchTerm(e.target.value)}
                />
            </div>
            <JobFilterBar setSelectedStatus={setSelectedStatus} />
        </div>
    )
}

export default ActionBar
