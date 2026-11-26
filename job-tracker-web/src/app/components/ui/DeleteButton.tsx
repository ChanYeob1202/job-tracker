"use client";

type DeleteButtonProps = {
  onClick: () => void;
  disabled?: boolean;
  // Button text. Defaults to "Delete"; pass e.g. "Deleting…" while a request runs.
  children?: React.ReactNode;
};

// Reusable "danger" button. It knows nothing about jobs or APIs —
// the parent decides what clicking it actually does.
function DeleteButton({ onClick, disabled, children = "Delete" }: DeleteButtonProps) {
  return (
    <button
      type="button" // inside a <form>, a button without a type defaults to "submit"
      onClick={onClick}
      disabled={disabled}
      className="rounded-lg px-4 py-2 text-sm font-medium text-rose-600 ring-1 ring-rose-200 transition hover:bg-rose-50 hover:cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  );
}

export default DeleteButton;
