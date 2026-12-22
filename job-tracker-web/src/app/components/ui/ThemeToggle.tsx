"use client";
import { useSyncExternalStore } from "react";
import { LuMoon, LuSun } from "react-icons/lu";
import { getTheme, setTheme, subscribeToTheme } from "@/lib/theme";

// useSyncExternalStore = "read a value that lives OUTSIDE React (here: the
// `dark` class on <html>) and re-render when it changes".
// On the server there is no <html> to look at, so getServerSnapshot returns
// null and we draw a same-size placeholder (avoids a hydration mismatch).
export default function ThemeToggle({ className = "" }: { className?: string }) {
  const theme = useSyncExternalStore(subscribeToTheme, getTheme, () => null);
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Light mode" : "Dark mode"}
      className={`grid h-9 w-9 place-items-center rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-gray-900 hover:cursor-pointer dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100 ${className}`}
    >
      {theme === null ? null : isDark ? <LuSun className="text-lg" /> : <LuMoon className="text-lg" />}
    </button>
  );
}
