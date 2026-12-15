'use client'

import * as React from 'react'
import { Check, Copy, Loader2, Send, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { RichText } from '@/components/rich-text'
import { letterOf } from '@/data/types'
import type { Question } from '@/data/types'
import { OFFLINE_MODE } from '@/lib/use-auth'

let aiStatusPromise: Promise<{ enabled: boolean; model: string | null }> | null = null

function checkAiStatus(): Promise<{ enabled: boolean; model: string | null }> {
  if (OFFLINE_MODE) return Promise.resolve({ enabled: false, model: null })
  if (!aiStatusPromise) {
    aiStatusPromise = fetch('/api/ai/explain')
      .then((r) => (r.ok ? r.json() : { enabled: false, model: null }))
      .catch(() => ({ enabled: false, model: null }))
  }
  return aiStatusPromise
}

function buildCopyPrompt(q: Question, userSelected?: string | null): string {
  const opts = q.options?.map((o, i) => `${letterOf(i)}. ${o}`).join('\n') ?? ''
  return [
    `我在刷考研 408 真题（${q.id}，考点：${q.topic}），请帮我用最直白的方式讲透这道题，并给一句考场秒杀口诀：`,
    '',
    `【题干】${q.question}`,
    q.code ? `\`\`\`${q.code.lang}\n${q.code.text}\n\`\`\`` : '',
    opts ? `【选项】\n${opts}` : '',
    userSelected ? `【我的选择】${userSelected}` : '',
    `【参考答案】${q.type === 'single' ? q.answer : (q.answerText ?? '')}`,
    `【原解析】${q.explanation}`,
    '',
    '请重点帮我讲清：1) 为什么我选的（或常见干扰项）是错的；2) 举一个极简小例子验证；3) 下次怎么 10 秒内秒杀同类题。',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
}

const PRESETS = [
  '为什么我选的或常见干扰项错了？',
  '给我举一个极简小反例验证',
  '总结一句考场秒杀口诀',
]

export function QuestionAiHelper({
  q,
  userSelected,
}: {
  q: Question
  userSelected?: string | null
}) {
  const [copied, setCopied] = React.useState(false)
  const [aiEnabled, setAiEnabled] = React.useState(false)
  const [openAi, setOpenAi] = React.useState(false)
  const [input, setInput] = React.useState('')
  const [loading, setLoading] = React.useState(false)
  const [reply, setReply] = React.useState<string | null>(null)
  const [err, setErr] = React.useState<string | null>(null)

  React.useEffect(() => {
    void checkAiStatus().then((s) => setAiEnabled(s.enabled))
  }, [])

  React.useEffect(() => {
    setReply(null)
    setErr(null)
    setInput('')
    setOpenAi(false)
  }, [q.id])

  const copyContext = async () => {
    const txt = buildCopyPrompt(q, userSelected)
    try {
      await navigator.clipboard.writeText(txt)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      /* 忽略剪贴板权限拒绝 */
    }
  }

  const ask = async (followUp: string) => {
    const trimmed = followUp.trim()
    if (!trimmed || loading) return
    setLoading(true)
    setErr(null)
    try {
      const res = await fetch('/api/ai/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q.question,
          options: q.options,
          answer: q.type === 'single' ? q.answer : q.answerText,
          userSelected: userSelected ?? undefined,
          explanation: q.explanation,
          topic: q.topic,
          followUp: trimmed,
        }),
      })
      const data = (await res.json().catch(() => ({}))) as { reply?: string; error?: string }
      if (!res.ok) throw new Error(data.error || '请求失败')
      setReply(data.reply ?? '')
      setInput('')
    } catch (e) {
      setErr(e instanceof Error ? e.message : '请求失败')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 gap-1.5 font-mono text-xs"
          onClick={copyContext}
        >
          {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
          {copied ? '已复制题干与追问 Prompt' : '复制给 AI 追问'}
        </Button>

        {aiEnabled && (
          <Button
            type="button"
            size="sm"
            variant={openAi ? 'secondary' : 'outline'}
            className="h-7 gap-1.5 font-mono text-xs"
            onClick={() => setOpenAi((v) => !v)}
          >
            <Sparkles className="h-3 w-3 text-primary" />
            {openAi ? '收起 AI 助教' : '站内 AI 追问'}
          </Button>
        )}
      </div>

      {aiEnabled && openAi && (
        <div className="rounded-lg border border-primary/30 bg-primary/[0.04] p-3.5">
          <div className="mb-2 flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                disabled={loading}
                onClick={() => void ask(p)}
                className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground disabled:opacity-50"
              >
                {p}
              </button>
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void ask(input)
            }}
          >
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="输入你的疑问，如：为什么这题不能用贪心？"
              className="h-8 text-xs"
              disabled={loading}
            />
            <Button type="submit" size="sm" className="h-8 gap-1 px-3" disabled={loading || !input.trim()}>
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              追问
            </Button>
          </form>
          {err && <p className="mt-2 font-mono text-xs text-rose-600 dark:text-rose-400">{err}</p>}
          {reply && (
            <div className="mt-3 rounded-md border bg-card/90 p-3 text-sm">
              <p className="mb-1 font-mono text-[10px] font-semibold text-primary">✦ AI 助教解析</p>
              <RichText text={reply} className="text-sm text-foreground/90" />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
