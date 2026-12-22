"use client";
import { useState } from 'react'
import { useRouter } from "next/navigation" 
import { useAuth } from "@/context/AuthContext";
import ThemeToggle from "./ui/ThemeToggle";

const CHEERS = [
  "You got this!",
  "Keep going strong",
  "One step at a time",
  "You are not alone",
  "Your dream is close"
]

export default function JobPageNav() {

  // Pick a random cheer once, on first render. Lazy initializer avoids a
  // post-mount setState (and the react-hooks/set-state-in-effect error).
  const [ cheer ] = useState(() => CHEERS[Math.floor(Math.random() * CHEERS.length)]);


  const { user, logOut} = useAuth();
  
  const router = useRouter();

  const authButtonClass =
    "text-sm font-semibold text-gray-600 dark:text-gray-400 transition hover:text-brand-600 dark:hover:text-brand-400 hover:cursor-pointer"

  const primaryButtonClass =
    "rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:cursor-pointer hover:bg-brand-700"

  return (
    <nav className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-4 border-b border-black/5 dark:border-white/10 bg-(--background)/80 px-6 py-3 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <h1
            onClick={() => router.push("/")}
            className="text-xl font-bold tracking-tight text-brand-600 dark:text-brand-400 transition hover:cursor-pointer hover:opacity-80"
          >
            Landr
          </h1>
          <span aria-hidden className="hidden h-5 w-px bg-gray-300 sm:block" />
          <span className="hidden text-xs font-medium text-gray-400 dark:text-gray-500 sm:block">
            From applied to offer
          </span>
        </div>
        <div className="flex items-center gap-3">
        <ThemeToggle />
        { user ?
          <div className="flex items-center gap-4">
            <span className="text-sm text-gray-500 dark:text-gray-400">{cheer} <span className="font-semibold text-gray-900 dark:text-gray-100">{user?.userName}</span>!</span>
            <button
              className={authButtonClass}
              onClick={() => {
                logOut();
                router.push("/")
              }}>Sign out</button>

          </div>
            :
          <button className={primaryButtonClass} onClick={() => router.push("/signin")}>Sign In</button>}
        </div>
    </nav>
  );
}
