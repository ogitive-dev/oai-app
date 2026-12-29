// The markdown of an answer. Raw HTML is not rendered, and neither are remote
// pictures: loading one would tell a stranger's server who is reading.

import { isValidElement, memo, type ReactNode } from "react"
import ReactMarkdown, { type Components } from "react-markdown"
import remarkGfm from "remark-gfm"
import { CopyButton } from "./CopyButton.tsx"

const COMPONENTS: Components = {
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
  img: ({ alt }) => alt,
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  table: ({ children }) => (
    // A wide table scrolls by itself on a phone.
    <div data-slot="table" className="overflow-x-auto">
      <table>{children}</table>
    </div>
  ),
}

function CodeBlock({ children }: { children: ReactNode }) {
  const code = isValidElement<{ className?: string; children?: ReactNode }>(
    children
  )
    ? children.props
    : {}
  const language = /language-(\S+)/.exec(code.className ?? "")?.[1]
  const text = String(code.children ?? "").replace(/\n$/, "")

  return (
    <div
      data-slot="code-block"
      className="overflow-hidden rounded-lg border bg-muted text-[12.5px]"
    >
      <div className="flex items-center justify-between border-b py-1 pr-1.5 pl-3 text-xs text-muted-foreground">
        <span className="font-mono">{language}</span>
        <CopyButton text={text} />
      </div>
      <pre className="overflow-x-auto px-3 py-2.5 [overflow-wrap:normal]">
        <code className="font-mono">{text}</code>
      </pre>
    </div>
  )
}

export const Markdown = memo(function Markdown({
  text,
  streaming = false,
}: {
  text: string
  streaming?: boolean
}) {
  return (
    <div className="oai-md" data-streaming={streaming || undefined}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
        {text}
      </ReactMarkdown>
    </div>
  )
})
