"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import ThemeToggle from "./ui/ThemeToggle";
import {
  LuLayoutDashboard,
  LuSettings,
  LuLogOut,
  LuChevronsUpDown,
} from "react-icons/lu";
import type { IconType } from "react-icons";

type NavItem = {
  label: string;
  href: string;
  icon: IconType;
  /** Placeholder routes that don't exist yet render as inert, muted items. */
  ready?: boolean;
};

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/", icon: LuLayoutDashboard, ready: true },
  { label: "Settings", href: "/settings", icon: LuSettings },
];

type SidebarProps = {
  /** Mobile drawer open state. On desktop the sidebar is always visible. */
  isOpen: boolean;
  onClose: () => void;
};

export default function Sidebar({ isOpen, onClose }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logOut } = useAuth();

  const [menuOpen, setMenuOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  // Close the profile menu when clicking anywhere outside it, or on Escape.
  // We listen on the whole document only while the menu is open, then clean up.
  useEffect(() => {
    if (!menuOpen) return;

    function handlePointer(e: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }

    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [menuOpen]);

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-40 flex h-screen w-64 shrink-0 flex-col border-r border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 px-4 py-5 transition-transform duration-200 ease-out md:sticky md:top-0 md:z-auto md:w-50 md:translate-x-0 md:bg-white/80 dark:md:bg-gray-900/80 md:backdrop-blur-md ${
        isOpen ? "translate-x-0" : "-translate-x-full"
      }`}
    >
      {/* Logo + theme toggle */}
      <div className="flex items-center justify-between">
      <button
        type="button"
        onClick={() => {
          router.push("/");
          onClose();
        }}
        className="flex items-center gap-2.5 px-2 hover:cursor-pointer"
      >
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-sm font-bold text-white">
          L
        </span>
        <span className="text-lg font-bold tracking-tight text-gray-900 dark:text-gray-100">
          Landr
        </span>
      </button>
      <ThemeToggle />
      </div>

      {/* Nav */}
      <nav className="mt-8 flex flex-col gap-1">
        {NAV_ITEMS.map(({ label, href, icon: Icon, ready }) => {
          const active = pathname === href;

          const base =
            "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition";

          if (!ready) {
            // No page exists yet — show it, but make clear it's not clickable.
            return (
              <span
                key={label}
                title="Coming soon"
                className={`${base} cursor-not-allowed text-gray-300 dark:text-gray-600`}
              >
                <Icon className="text-lg" />
                {label}
              </span>
            );
          }

          return (
            <Link
              key={label}
              href={href}
              onClick={onClose}
              className={`${base} ${
                active
                  ? "bg-brand-50 dark:bg-brand-500/15 text-brand-700 dark:text-brand-300"
                  : "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-100"
              }`}
            >
              <Icon className="text-lg" />
              {label}
            </Link>
          );
        })}
      </nav>

      {/* User menu, pinned to the bottom. Sign out lives in a popover that
          opens on click; `relative` anchors the absolutely-positioned menu. */}
      <div ref={profileRef} className="relative mt-auto border-t border-gray-100 dark:border-gray-800 pt-4">
        <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition hover:bg-gray-100 dark:hover:bg-gray-800 hover:cursor-pointer"
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-600 text-sm font-semibold text-white">
            {user?.userName?.charAt(0).toUpperCase() ?? "?"}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">
              {user?.userName}
            </p>
            <p className="truncate text-xs text-gray-400 dark:text-gray-500">{user?.email}</p>
          </div>
          <LuChevronsUpDown className="shrink-0 text-gray-400 dark:text-gray-500" />
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute bottom-full left-0 mb-2 w-full rounded-lg border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 p-1 shadow-lg"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                logOut();
                router.push("/");
              }}
              className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 transition hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-100 hover:cursor-pointer"
            >
              <LuLogOut className="text-lg" />
              Sign out
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
