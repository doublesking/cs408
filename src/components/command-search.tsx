'use client'

import * as React from 'react'
import { ArrowLeft, BookOpen, FileQuestion, Layers, Search } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { ALL_QUESTIONS } from '@/data'
import { NOTE_CATEGORIES } from '@/data/notes'
import { TEMPLATE_LIST, type SolutionTemplate } from '@/data/templates'
import { SUBJECTS } from '@/data/types'
import { useUI } from '@/lib/store'

const FLAT_CHAPTERS = NOTE_CATEGORIES.flatMap((cat) =>
  cat.chapters.map((ch) => ({ cat, ch })),
)

/** 全局 Cmd/Ctrl + K 秒搜命令面板：支持搜索 47 章笔记、50 个固定题型模板与 1636 道题目 */
export function CommandSearch({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
}) {
  const openNoteChapter = useUI((s) => s.openNoteChapter)
  const openQuestion = useUI((s) => s.openQuestion)
  const [query, setQuery] = React.useState('')
  const [activeTemplate, setActiveTemplate] = React.useState<SolutionTemplate | null>(null)

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        onOpenChange(!open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onOpenChange])

  React.useEffect(() => {
    if (!open) {
      setQuery('')
      setActiveTemplate(null)
    }
  }, [open])

  const kw = query.trim().toLowerCase()

  const chapters = React.useMemo(() => {
    if (!kw) return FLAT_CHAPTERS.filter(({ ch }) => ch.id.includes('supplement') || ch.id.includes('formula') || ch.id.includes('quick') || ch.id.includes('sprint')).slice(0, 6)
    return FLAT_CHAPTERS.filter(({ cat, ch }) =>
      `${cat.title} ${ch.title} ${ch.brief} ${(ch.tags ?? []).join(' ')} ${(ch.topicKeywords ?? []).join(' ')}`
        .toLowerCase()
        .includes(kw),
    ).slice(0, 6)
  }, [kw])

  const templates = React.useMemo(() => {
    if (!kw) return TEMPLATE_LIST.slice(-6)
    return TEMPLATE_LIST.filter((t) =>
      `${t.title} ${t.scene} ${t.steps.join(' ')} ${SUBJECTS[t.subject].name}`
        .toLowerCase()
        .includes(kw),
    ).slice(0, 6)
  }, [kw])

  const questions = React.useMemo(() => {
    if (!kw) return []
    return ALL_QUESTIONS.filter((q) =>
      `${q.id} ${q.topic} ${q.question} ${q.origin ?? ''}`
        .toLowerCase()
        .includes(kw),
    ).slice(0, 10)
  }, [kw])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl gap-0 overflow-hidden p-0">
        <DialogHeader className="sr-only">
          <DialogTitle>全局秒搜</DialogTitle>
          <DialogDescription>搜索 408 笔记章节、50 个固定题型模板与 1636 道题目</DialogDescription>
        </DialogHeader>

        {activeTemplate ? (
          <div className="flex max-h-[75vh] flex-col overflow-y-auto p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 font-mono text-xs"
                onClick={() => setActiveTemplate(null)}
              >
                <ArrowLeft className="h-3.5 w-3.5" /> 返回搜索
              </Button>
              <span className="font-mono text-xs text-primary">
                {SUBJECTS[activeTemplate.subject].name} · {activeTemplate.id}
              </span>
            </div>
            <h3 className="text-lg font-bold">{activeTemplate.title}</h3>
            <p className="mt-1 text-xs text-muted-foreground">适用题型：{activeTemplate.scene}</p>
            <ol className="mt-4 space-y-2 text-sm">
              {activeTemplate.steps.map((st, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-primary/15 font-mono text-[11px] font-bold text-primary">
                    {i + 1}
                  </span>
                  <span className="leading-relaxed">{st}</span>
                </li>
              ))}
            </ol>
            {activeTemplate.warn && (
              <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/[0.06] p-3 text-xs leading-relaxed text-foreground/90">
                <b className="text-rose-600 dark:text-rose-400">⚠ 高频踩坑：</b>
                {activeTemplate.warn}
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 border-b px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
              <Input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="秒搜知识点、公式、50 个模板或 1636 道题（如：红黑树 / Cache / PV / 2025）…"
                className="h-8 border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0"
              />
              <kbd className="hidden rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
                ESC
              </kbd>
            </div>

            <div className="max-h-[65vh] overflow-y-auto p-3">
              {chapters.length > 0 && (
                <section className="mb-4">
                  <p className="mb-1.5 px-2 font-mono text-[11px] font-semibold text-muted-foreground">
                    {kw ? `笔记章节（${chapters.length}）` : '冲刺速查推荐章节'}
                  </p>
                  <div className="flex flex-col gap-1">
                    {chapters.map(({ cat, ch }) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          openNoteChapter(ch.id)
                          onOpenChange(false)
                        }}
                        className="flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-accent"
                      >
                        <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{ch.title}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {cat.title} · {ch.brief}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {templates.length > 0 && (
                <section className="mb-4">
                  <p className="mb-1.5 px-2 font-mono text-[11px] font-semibold text-muted-foreground">
                    固定题型解题模板（共 {TEMPLATE_LIST.length} 个）
                  </p>
                  <div className="flex flex-col gap-1">
                    {templates.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActiveTemplate(t)}
                        className="flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-accent"
                      >
                        <Layers className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{t.title}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {SUBJECTS[t.subject].name} · {t.scene}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {questions.length > 0 && (
                <section>
                  <p className="mb-1.5 px-2 font-mono text-[11px] font-semibold text-muted-foreground">
                    匹配题目（展示前 {questions.length} 条）
                  </p>
                  <div className="flex flex-col gap-1">
                    {questions.map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => {
                          openQuestion(q.id)
                          onOpenChange(false)
                        }}
                        className="flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-accent"
                      >
                        <FileQuestion className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
                            <span>{q.id}</span>
                            <span>{q.year > 0 ? `${q.year}真题` : q.origin}</span>
                            <span className="text-primary">{q.topic}</span>
                          </p>
                          <p className="truncate text-sm">{q.question}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {kw && chapters.length === 0 && templates.length === 0 && questions.length === 0 && (
                <p className="py-10 text-center font-mono text-xs text-muted-foreground">
                  未找到包含「{query}」的笔记、模板或题目
                </p>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
