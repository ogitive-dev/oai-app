/** The symbol of the logo while the first word is on its way (docs/design). */
export function ThinkingMark() {
  return (
    <svg className="size-7 shrink-0" viewBox="0 0 104 104" aria-hidden="true">
      <circle
        cx="52"
        cy="52"
        r="46"
        fill="none"
        stroke="currentColor"
        strokeWidth="12"
      />
      <path
        className="oai-eye-closed"
        d="M28 44 a8 8 0 0 1 16 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="7.5"
        strokeLinecap="round"
      />
      <circle
        className="oai-eye-open"
        cx="36"
        cy="41"
        r="6.5"
        fill="currentColor"
      />
      <path
        className="oai-eye-closed oai-eye-right"
        d="M60 44 a8 8 0 0 1 16 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="7.5"
        strokeLinecap="round"
      />
      <circle
        className="oai-eye-open oai-eye-right"
        cx="68"
        cy="41"
        r="6.5"
        fill="currentColor"
      />
      <path d="M29 56 H75 A23 23 0 0 1 29 56 Z" fill="currentColor" />
    </svg>
  )
}
