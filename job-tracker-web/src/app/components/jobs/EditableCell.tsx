"use client";

import { useState } from "react";
type EditableCellProps = {
  value: string;
  type?: "text" | "select" | "date" | "url";
  options?: readonly string[];
  display?: React.ReactNode;
  onSave: (newValue: string) => Promise<void>;
};

function EditableCell({
  value,
  type = "text",
  options,
  display,
  onSave,
}: EditableCellProps) {
  const stored = value ?? "";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(stored);
  const [saving, setSaving] = useState(false);

  function startEdit() {
    setDraft(stored);
    setEditing(true);
  }

  function cancel() {
    setDraft(stored);
    setEditing(false);
  }

  async function commit(newValue: string) {
    if (newValue === stored) {
      setEditing(false);
      return;
    }

    setSaving(true);
    try {
      await onSave(newValue);
      setEditing(false);
    } catch (err) {
      console.error(err);
      alert("Failed to save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    const readLabel = display || stored || "-";
    if (type === "url" && stored) {
      return (
        <span className="flex items-center gap-1">
          <a
            href={stored}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand-600 dark:text-brand-400 underline hover:text-brand-700 dark:hover:text-brand-300 truncate"
          >
            {readLabel}
          </a>
          <button
            type="button"
            onClick={startEdit}
            aria-label="Edit"
            className="text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 cursor-pointer px-1"
          >
            ✎
          </button>
        </span>
      );
    }

    // Only plain-text values truncate. Custom `display` nodes (status/source
    // pills) render a `ring` box-shadow that sits outside the border-box, and
    // `truncate`'s `overflow: hidden` would clip that ring — so skip it there.
    return (
      <button
        type="button"
        onClick={startEdit}
        className={`block text-left w-full min-h-5 rounded px-1 -mx-1 cursor-pointer ${display ? "" : "truncate"}`}
      >
        {readLabel}
      </button>
    );
  }

  const inputClass =
    "border border-brand-400 rounded px-1 py-0.5 text-sm w-full focus:outline-none focus:ring-2 focus:ring-brand-500/30";

  if (type === "select" && options) {
    return (
      <select
        autoFocus
        disabled={saving}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          commit(e.target.value);
        }}
        onBlur={() => setEditing(false)}
        className={inputClass}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  }

  return (
    <input
      autoFocus
      disabled={saving}
      type={type === "date" ? "date" : type === "url" ? "url" : "text" }
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => commit(draft)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          cancel();
        }
      }}
      className={inputClass}
    />
  );
}

export default EditableCell;
