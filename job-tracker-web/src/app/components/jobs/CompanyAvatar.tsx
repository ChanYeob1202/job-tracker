// Monogram square for a company. Colour is derived from the name, so the same
// company always gets the same colour — in the table and the follow-up cards.
const AVATAR_COLORS = [
  "bg-brand-100 dark:bg-brand-500/20 text-brand-700 dark:text-brand-300",
  "bg-accent-200 dark:bg-accent-500/20 text-accent-700 dark:text-accent-300",
  "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300",
  "bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300",
  "bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300",
  "bg-cyan-100 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300",
  "bg-lime-100 dark:bg-lime-500/20 text-lime-700 dark:text-lime-300",
  "bg-fuchsia-100 dark:bg-fuchsia-500/20 text-fuchsia-700 dark:text-fuchsia-300",
];

function avatarColor(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

const SIZES = {
  sm: "h-8 w-8 text-xs",
  md: "h-9 w-9 text-sm",
};

function CompanyAvatar({ company, size = "md" }: { company: string; size?: keyof typeof SIZES }) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-lg font-bold ${SIZES[size]} ${avatarColor(company)}`}
    >
      {company.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

export default CompanyAvatar;
