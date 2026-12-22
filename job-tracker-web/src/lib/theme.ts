// Everything about light/dark mode that isn't a React component lives here.
//
// The source of truth is ONE class on <html>: if it has `dark`, every
// `dark:` Tailwind class turns on. We also save the choice in localStorage
// so it survives a page reload.

export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "theme";

// This runs as an inline <script> in <head>, BEFORE React loads. Without it the
// page would paint light first and then flip to dark (a "flash").
// It's a plain string because it must run before any of our bundled code exists.
// Order: saved choice → otherwise the operating system's setting.
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.classList.toggle("dark",t==="dark")}catch(e){}})();`;

export function getTheme(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

export function setTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Private mode / storage disabled: the theme still changes, it just won't persist.
  }
}

// Lets React listen for "the <html> class changed", so every ThemeToggle on the
// page stays in sync, even if something other than a toggle changed the theme.
export function subscribeToTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}
