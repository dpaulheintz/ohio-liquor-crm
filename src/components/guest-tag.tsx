import { cn } from '@/lib/utils';

/** Marks a name that isn't a CRM account (a guest barrel pick or a guest visit). */
export function GuestTag({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded border border-sky-300 bg-sky-50 px-1 py-px text-[10px] font-semibold uppercase leading-none tracking-wide text-sky-800 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-200',
        className,
      )}
      title="Not a CRM account"
      data-guest-tag
    >
      Guest
    </span>
  );
}
