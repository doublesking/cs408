'use client'

import React from 'react'
import { cn } from '@/lib/utils'

/**
 * 轻量富文本：支持 **加粗**、`行内代码` 与换行。
 * 当 cloze=true（背诵挖空模式）时，**加粗核心词** 变为点击显隐的遮罩胶囊，专治看过记不住。
 */
export function RichText({
  text,
  className,
  cloze = false,
}: {
  text: string
  className?: string
  cloze?: boolean
}) {
  const lines = text.split('\n')
  return (
    <div className={cn('leading-relaxed whitespace-pre-wrap break-words', className)}>
      {lines.map((line, i) => (
        <React.Fragment key={i}>
          {i > 0 && <br />}
          {renderInline(line, cloze)}
        </React.Fragment>
      ))}
    </div>
  )
}

function ClozeToken({ text }: { text: string }) {
  const [shown, setShown] = React.useState(false)
  return (
    <button
      type="button"
      onClick={() => setShown((v) => !v)}
      title={shown ? '点击重新遮盖' : '点击查看答案'}
      className={cn(
        'mx-0.5 inline rounded px-1.5 py-0.5 font-semibold transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring',
        shown
          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
          : 'border-b border-dashed border-primary/70 bg-primary/15 text-transparent select-none hover:bg-primary/25',
      )}
    >
      {text}
    </button>
  )
}

function renderInline(line: string, cloze: boolean): React.ReactNode[] {
  const parts: React.ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g
  let last = 0
  let m: RegExpExecArray | null
  let key = 0
  while ((m = re.exec(line)) !== null) {
    if (m.index > last) {
      parts.push(<React.Fragment key={key++}>{line.slice(last, m.index)}</React.Fragment>)
    }
    const tok = m[0]
    if (tok.startsWith('**')) {
      const inner = tok.slice(2, -2)
      if (cloze) {
        parts.push(<ClozeToken key={key++} text={inner} />)
      } else {
        parts.push(
          <strong key={key++} className="font-semibold text-foreground">
            {inner}
          </strong>,
        )
      }
    } else {
      parts.push(
        <code
          key={key++}
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-emerald-700 dark:text-emerald-300"
        >
          {tok.slice(1, -1)}
        </code>,
      )
    }
    last = m.index + tok.length
  }
  if (last < line.length) {
    parts.push(<React.Fragment key={key++}>{line.slice(last)}</React.Fragment>)
  }
  return parts
}
