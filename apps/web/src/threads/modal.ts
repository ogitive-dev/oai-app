// The look shared by the modals of the design (D-036), the same on a phone and
// on a desktop. The darker overlay is in components/ui.

export const MODAL = {
  content:
    "gap-2 rounded-lg bg-card p-6 text-card-foreground dark:border dark:border-foreground/14 dark:bg-muted dark:ring-0",
  title: "text-[17px] leading-snug font-semibold",
  footer: "mx-0 mt-3 mb-0 border-t-0 bg-transparent p-0",
  cancel: "bg-card",
} as const
