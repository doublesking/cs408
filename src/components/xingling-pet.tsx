'use client'

import * as React from 'react'
import {
  BookOpen,
  Check,
  Copy,
  Loader2,
  Maximize2,
  MessageCircle,
  Minimize2,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { RichText } from '@/components/rich-text'
import { letterOf } from '@/data/types'
import { useUI, type PetQuestionContext } from '@/lib/store'
import { OFFLINE_MODE } from '@/lib/use-auth'
import { cn } from '@/lib/utils'

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  mode?: 'free' | 'hint' | 'explain'
  error?: boolean
}

const LOOK_FILES = [
  'look-000.png',
  'look-022-5.png',
  'look-045.png',
  'look-067-5.png',
  'look-090.png',
  'look-112-5.png',
  'look-135.png',
  'look-157-5.png',
  'look-180.png',
  'look-202-5.png',
  'look-225.png',
  'look-247-5.png',
  'look-270.png',
  'look-292-5.png',
  'look-315.png',
  'look-337-5.png',
] as const

const HINT_PRESETS = [
  '这道题考什么知识点？',
  '给个解题思路提示（别说答案）',
  '这道题涉及的核心公式是什么？',
]

const EXPLAIN_PRESETS = [
  '为什么我选的或常见干扰项错了？',
  '给我举个极简小反例验证',
  '总结一句 10 秒考场口诀',
]

const FREE_PRESETS = [
  '用口诀帮我速记红黑树定义与插入',
  'TLB / Page / Cache 哪些组合不可能？',
  'PV 大题防死锁怎么快速自查？',
]

function buildCopyPrompt(q: PetQuestionContext): string {
  const opts = q.options?.map((o, i) => `${letterOf(i)}. ${o}`).join('\n') ?? ''
  if (!q.answered) {
    return [
      `我正在做考研 408 题目（${q.id}，考点：${q.topic}），请【不要直接告诉我答案或选项字母】，只给我讲解涉及的知识点、核心公式和审题思路提示：`,
      '',
      `【题干】${q.question}`,
      q.code ? `\`\`\`${q.code.lang}\n${q.code.text}\n\`\`\`` : '',
      opts ? `【选项】\n${opts}` : '',
    ]
      .filter((x) => x !== undefined)
      .join('\n')
  }
  return [
    `我在刷考研 408 真题（${q.id}，考点：${q.topic}），请帮我用最直白的方式讲透这道题，并给一句考场秒杀口诀：`,
    '',
    `【题干】${q.question}`,
    q.code ? `\`\`\`${q.code.lang}\n${q.code.text}\n\`\`\`` : '',
    opts ? `【选项】\n${opts}` : '',
    q.userSelected ? `【我的选择】${q.userSelected}` : '',
    q.answer ? `【参考答案】${q.answer}` : '',
    q.explanation ? `【原解析】${q.explanation}` : '',
  ]
    .filter((x) => x !== undefined)
    .join('\n')
}

export function XinglingPet() {
  const view = useUI((s) => s.view)
  const petOpen = useUI((s) => s.petOpen)
  const setPetOpen = useUI((s) => s.setPetOpen)
  const petQuestion = useUI((s) => s.petQuestion)
  const petChapter = useUI((s) => s.petChapter)
  const petPromptRequest = useUI((s) => s.petPromptRequest)
  const consumePetPrompt = useUI((s) => s.consumePetPrompt)

  const [aiEnabled, setAiEnabled] = React.useState<boolean | null>(null)
  const [aiModel, setAiModel] = React.useState<string | null>(null)
  const [bindContext, setBindContext] = React.useState(true)
  const [messages, setMessages] = React.useState<ChatMessage[]>([])
  const [input, setInput] = React.useState('')
  const [loading, setLoading] = React.useState(false)
  const [lastError, setLastError] = React.useState(false)
  const [justReplied, setJustReplied] = React.useState(false)
  const [hovering, setHovering] = React.useState(false)
  const [copied, setCopied] = React.useState(false)
  const [lookIndex, setLookIndex] = React.useState<number | null>(null)
  const [wide, setWide] = React.useState(false)
  const [panelWidth, setPanelWidth] = React.useState<number | null>(null)
  const resizeRef = React.useRef<{ active: boolean; startX: number; startW: number }>({
    active: false,
    startX: 0,
    startW: 520,
  })

  // 拖拽偏移量（相对默认右下角位置）
  const [offset, setOffset] = React.useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const dragRef = React.useRef<{
    active: boolean
    moved: boolean
    startX: number
    startY: number
    origX: number
    origY: number
  }>({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 })
  const petBtnRef = React.useRef<HTMLButtonElement>(null)
  const listRef = React.useRef<HTMLDivElement>(null)

  // 检测服务端 AI 状态
  React.useEffect(() => {
    if (OFFLINE_MODE) {
      setAiEnabled(false)
      return
    }
    fetch('/api/ai/explain')
      .then((r) => (r.ok ? r.json() : { enabled: false, model: null }))
      .then((d: { enabled?: boolean; model?: string | null }) => {
        setAiEnabled(Boolean(d.enabled))
        setAiModel(d.model ?? null)
      })
      .catch(() => setAiEnabled(false))
  }, [])

  // 桌面端 16 方向视线跟随鼠标
  React.useEffect(() => {
    let raf = 0
    const onMove = (e: MouseEvent) => {
      if (dragRef.current.active) return
      if (raf) return
      raf = window.requestAnimationFrame(() => {
        raf = 0
        const el = petBtnRef.current
        if (!el) return
        const rect = el.getBoundingClientRect()
        const cx = rect.left + rect.width / 2
        const cy = rect.top + rect.height / 2
        const dx = e.clientX - cx
        const dy = e.clientY - cy
        const dist = Math.hypot(dx, dy)
        if (dist < 48 || dist > 560) {
          setLookIndex(null)
          return
        }
        // 0° 为正上方，顺时针计角（与 manifest.json 一致）
        const deg = (Math.atan2(dx, -dy) * 180) / Math.PI
        const norm = (deg + 360) % 360
        const idx = Math.round(norm / 22.5) % 16
        setLookIndex(idx)
      })
    }
    window.addEventListener('mousemove', onMove, { passive: true })
    return () => {
      window.removeEventListener('mousemove', onMove)
      if (raf) window.cancelAnimationFrame(raf)
    }
  }, [])

  // 新消息自动滚底
  React.useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight
    }
  }, [messages, loading, petOpen])

  // 计算当前问答模式
  const effectiveQuestion = bindContext ? petQuestion : null
  const effectiveChapter = bindContext && !effectiveQuestion ? petChapter : null
  const mode: 'free' | 'hint' | 'explain' = effectiveQuestion
    ? effectiveQuestion.answered
      ? 'explain'
      : 'hint'
    : 'free'

  const sendMessage = React.useCallback(
    async (text: string) => {
      const prompt = text.trim()
      if (!prompt || loading) return
      const q = bindContext ? useUI.getState().petQuestion : null
      const ch = bindContext && !q ? useUI.getState().petChapter : null
      const reqMode: 'free' | 'hint' | 'explain' = q ? (q.answered ? 'explain' : 'hint') : 'free'

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: prompt,
        mode: reqMode,
      }
      const nextHistory = messages
        .filter((m) => !m.error)
        .slice(-6)
        .map((m) => ({ role: m.role, content: m.content }))

      setMessages((prev) => [...prev, userMsg])
      setInput('')
      setLoading(true)
      setLastError(false)
      setJustReplied(false)

      try {
        const res = await fetch('/api/ai/explain', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: reqMode,
            topic: q?.topic,
            question: q?.question,
            code: q?.code?.text,
            options: q?.options,
            userSelected: reqMode === 'explain' ? (q?.userSelected ?? undefined) : undefined,
            answer: reqMode === 'explain' ? q?.answer : undefined,
            explanation: reqMode === 'explain' ? q?.explanation : undefined,
            chapterTitle: ch?.title,
            history: nextHistory,
            followUp: prompt,
          }),
        })
        const data = (await res.json().catch(() => ({}))) as { reply?: string; error?: string }
        if (!res.ok) throw new Error(data.error || '星玲暂时连不上 AI 接口')
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: data.reply ?? '',
            mode: reqMode,
          },
        ])
        setJustReplied(true)
        setTimeout(() => setJustReplied(false), 4500)
      } catch (e) {
        setLastError(true)
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            content: e instanceof Error ? e.message : '请求失败，请稍后重试',
            error: true,
          },
        ])
      } finally {
        setLoading(false)
      }
    },
    [bindContext, loading, messages],
  )

  // 消费来自题卡的「问星玲」直发请求
  React.useEffect(() => {
    if (!petPromptRequest) return
    const req = consumePetPrompt()
    if (req?.text) {
      setBindContext(true)
      void sendMessage(req.text)
    }
  }, [petPromptRequest, consumePetPrompt, sendMessage])

  // 根据真实状态选择星玲贴图
  const petSprite = React.useMemo(() => {
    if (loading) return '/xingling/states/running.png'
    if (lastError) return '/xingling/states/failed.png'
    if (justReplied) return '/xingling/states/review.png'
    if (hovering) return '/xingling/states/waving.png'
    if (petOpen) return '/xingling/states/waiting.png'
    if (lookIndex !== null) return `/xingling/states/${LOOK_FILES[lookIndex]}`
    if (view === 'notes') return '/xingling/states/activity-learn.png'
    return '/xingling/states/idle.png'
  }, [loading, lastError, justReplied, hovering, petOpen, lookIndex, view])

  const headerPortrait = React.useMemo(() => {
    if (loading) return '/xingling/states/portrait-ponder.png'
    if (lastError) return '/xingling/states/failed.png'
    if (justReplied) return '/xingling/states/portrait-thumbs-up.png'
    return '/xingling/states/portrait-wave.png'
  }, [loading, lastError, justReplied])

  const presets = React.useMemo(() => {
    if (mode === 'hint') return HINT_PRESETS
    if (mode === 'explain') return EXPLAIN_PRESETS
    if (effectiveChapter) {
      return [
        `帮我提炼「${effectiveChapter.title}」最爱考的 3 个考点`,
        `这一章最容易踩的坑是什么？`,
        '给我几句考前速记口诀',
      ]
    }
    return FREE_PRESETS
  }, [mode, effectiveChapter])

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current.active) return
    const dx = e.clientX - dragRef.current.startX
    const dy = e.clientY - dragRef.current.startY
    if (Math.hypot(dx, dy) > 6) dragRef.current.moved = true
    if (!dragRef.current.moved) return
    const nextX = Math.min(20, Math.max(-(window.innerWidth - 110), dragRef.current.origX + dx))
    const nextY = Math.min(20, Math.max(-(window.innerHeight - 160), dragRef.current.origY + dy))
    setOffset({ x: nextX, y: nextY })
  }

  const onPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current.active) return
    const wasDrag = dragRef.current.moved
    dragRef.current.active = false
    e.currentTarget.releasePointerCapture(e.pointerId)
    if (!wasDrag) {
      setPetOpen(!petOpen)
    }
  }

  const handleCopy = async () => {
    if (!petQuestion) return
    try {
      await navigator.clipboard.writeText(buildCopyPrompt(petQuestion))
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      /* 忽略剪贴板权限拒绝 */
    }
  }

  const onResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    const curW = panelWidth ?? (wide ? 720 : 520)
    resizeRef.current = { active: true, startX: e.clientX, startW: curW }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeRef.current.active) return
    const dx = resizeRef.current.startX - e.clientX
    const maxW = Math.min(920, window.innerWidth - 48)
    const nextW = Math.max(380, Math.min(maxW, resizeRef.current.startW + dx))
    setPanelWidth(nextW)
  }

  const onResizeEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeRef.current.active) return
    resizeRef.current.active = false
    e.currentTarget.releasePointerCapture(e.pointerId)
  }

  const desktopWidth = panelWidth ?? (wide ? 720 : 520)

  return (
    <>
      {/* ============ 星玲悬浮对话面板（桌面端右侧通高可调宽，手机端 82vh 大屏） ============ */}
      {petOpen && (
        <aside
          aria-label="星玲 408 AI 助教"
          style={{ '--pet-w': `${desktopWidth}px` } as React.CSSProperties}
          className="fixed inset-x-2 bottom-16 z-50 flex h-[82vh] flex-col overflow-hidden rounded-2xl border border-primary/35 bg-background/95 shadow-2xl backdrop-blur-md md:inset-x-auto md:bottom-4 md:right-4 md:top-16 md:h-auto md:w-[var(--pet-w)] md:max-w-[calc(100vw-2rem)]"
        >
          {/* 桌面端左边缘拖拽调宽手柄 */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="拖拽调整星玲对话框宽度"
            title="按住左右拖拽调节宽度"
            onPointerDown={onResizeStart}
            onPointerMove={onResizeMove}
            onPointerUp={onResizeEnd}
            className="absolute inset-y-0 left-0 z-20 hidden w-2 cursor-ew-resize transition-colors hover:bg-primary/25 md:block"
          />

          {/* 头部角色栏 */}
          <div className="flex items-center gap-3 border-b bg-gradient-to-r from-violet-500/12 via-primary/8 to-transparent px-4 py-2.5">
            <img
              src={headerPortrait}
              alt="星玲"
              className="h-11 w-11 shrink-0 rounded-xl border border-primary/25 bg-card/80 object-contain p-0.5"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm font-bold">星玲 · 408 助教</h2>
                {aiModel && (
                  <span className="truncate rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-primary">
                    {aiModel.replace(/^global:/, '')}
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {loading
                  ? '正在飞速查阅 408 考点…'
                  : mode === 'hint'
                    ? '答题前也能问考点与思路，绝不剧透答案'
                    : mode === 'explain'
                      ? '已关联本题解析，随时追问错因与反例'
                      : '随时问我四科概念、公式与秒杀口诀'}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="hidden h-7 w-7 text-muted-foreground md:inline-flex"
                title={wide ? '恢复标准宽度' : '加宽阅读'}
                onClick={() => {
                  setPanelWidth(null)
                  setWide((v) => !v)
                }}
              >
                {wide ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </Button>
              {messages.length > 0 && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-muted-foreground"
                  title="清空对话"
                  onClick={() => {
                    setMessages([])
                    setLastError(false)
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              )}
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-7 text-muted-foreground"
                title="收起"
                onClick={() => setPetOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* 当前上下文状态栏 */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-3.5 py-2 text-[11px]">
            <div className="flex min-w-0 items-center gap-1.5">
              {mode === 'hint' && effectiveQuestion ? (
                <span className="inline-flex items-center gap-1 truncate font-medium text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  答题前防剧透 · {effectiveQuestion.topic}
                </span>
              ) : mode === 'explain' && effectiveQuestion ? (
                <span className="inline-flex items-center gap-1 truncate font-medium text-primary">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  已关联本题 · {effectiveQuestion.topic}
                </span>
              ) : effectiveChapter ? (
                <span className="inline-flex items-center gap-1 truncate font-medium text-primary">
                  <BookOpen className="h-3.5 w-3.5 shrink-0" />
                  笔记 · {effectiveChapter.title}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                  408 自由知识点问答
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {(petQuestion || petChapter) && (
                <button
                  type="button"
                  onClick={() => setBindContext((v) => !v)}
                  className={cn(
                    'rounded-full border px-2 py-0.5 font-mono text-[10px] transition-colors',
                    bindContext
                      ? 'border-primary/40 bg-primary/10 text-primary'
                      : 'border-border bg-card text-muted-foreground',
                  )}
                >
                  {bindContext ? '已联当前页' : '自由提问'}
                </button>
              )}
              {petQuestion && (
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 font-mono text-[10px] text-muted-foreground hover:text-foreground"
                  title="复制本题完整上下文给外部 AI"
                >
                  {copied ? <Check className="h-2.5 w-2.5 text-emerald-500" /> : <Copy className="h-2.5 w-2.5" />}
                  {copied ? '已复制' : '复制'}
                </button>
              )}
            </div>
          </div>

          {/* 聊天消息流 */}
          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
            {messages.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-4 text-center">
                <img
                  src="/xingling/states/portrait-cheer.png"
                  alt="星玲为你加油"
                  className="h-24 w-24 object-contain"
                />
                <div className="space-y-1">
                  <p className="text-sm font-semibold">
                    {mode === 'hint'
                      ? '卡壳了？先问考点，星玲绝不剧透答案！'
                      : mode === 'explain'
                        ? '这题哪一步没看懂？直接问星玲'
                        : '嗨！五天冲刺 408，随时问我任何知识点'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    点下方快捷胶囊，或直接输入问题（支持连续追问）
                  </p>
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={cn('flex gap-2', m.role === 'user' ? 'justify-end' : 'justify-start')}
                >
                  {m.role === 'assistant' && (
                    <img
                      src={m.error ? '/xingling/states/failed.png' : '/xingling/states/idle.png'}
                      alt="星玲"
                      className="mt-0.5 h-7 w-7 shrink-0 rounded-full border bg-card object-contain p-0.5"
                    />
                  )}
                  <div
                    className={cn(
                      'max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm',
                      m.role === 'user'
                        ? 'rounded-br-sm bg-primary text-primary-foreground'
                        : m.error
                          ? 'rounded-bl-sm border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                          : 'rounded-bl-sm border bg-card/90 text-foreground/90',
                    )}
                  >
                    {m.role === 'assistant' ? (
                      <RichText text={m.content} className="text-[14px] leading-6" />
                    ) : (
                      <p className="whitespace-pre-wrap text-[14px] leading-relaxed">{m.content}</p>
                    )}
                  </div>
                </div>
              ))
            )}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <img
                  src="/xingling/states/running.png"
                  alt="星玲思考中"
                  className="h-7 w-7 shrink-0 object-contain"
                />
                <div className="inline-flex items-center gap-1.5 rounded-2xl border bg-card px-3 py-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                  <span>星玲正在整理要点…</span>
                </div>
              </div>
            )}
          </div>

          {/* 快捷提问胶囊（单行横向滚动，不抢正文阅读高度） */}
          <div className="flex items-center gap-1.5 overflow-x-auto border-t bg-muted/20 px-3 py-1.5">
            {presets.map((p) => (
              <button
                key={p}
                type="button"
                disabled={loading || aiEnabled === false}
                onClick={() => void sendMessage(p)}
                className="shrink-0 whitespace-nowrap rounded-full border border-border bg-card px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground disabled:opacity-50"
              >
                {p}
              </button>
            ))}
          </div>

          {/* 输入框 */}
          <form
            className="flex items-center gap-2 border-t bg-background px-3 py-2.5"
            onSubmit={(e) => {
              e.preventDefault()
              void sendMessage(input)
            }}
          >
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                aiEnabled === false
                  ? '服务端未配置 AI_API_KEY（可点上方复制）'
                  : mode === 'hint'
                    ? '问考点/公式/思路（不剧透）…'
                    : '输入任意 408 知识点或追问…'
              }
              disabled={loading || aiEnabled === false}
              className="h-9 text-xs"
            />
            <Button
              type="submit"
              size="sm"
              className="h-9 shrink-0 gap-1 px-3"
              disabled={loading || aiEnabled === false || !input.trim()}
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            </Button>
          </form>
        </aside>
      )}

      {/* ============ 常驻右下角星玲桌宠本体（展开大抽屉时自动让位，避免被面板遮挡） ============ */}
      {!petOpen && (
        <div
          style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
          className="fixed bottom-16 right-3 z-50 flex flex-col items-end select-none md:bottom-5 md:right-5"
        >
        <button
          ref={petBtnRef}
          type="button"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onMouseEnter={() => setHovering(true)}
          onMouseLeave={() => setHovering(false)}
          aria-label={petOpen ? '收起星玲 408 助教' : '唤起星玲 408 助教（可拖拽移动）'}
          title="点击问星玲（答题前也能问考点不剧透）· 按住可拖拽移动"
          className={cn(
            'group relative flex flex-col items-center outline-none transition-transform duration-150 touch-none',
            hovering && !petOpen && '-translate-y-1',
          )}
        >
          {/* 悬浮小气泡提示 */}
          {!petOpen && (hovering || loading || justReplied) && (
            <span className="mb-1 max-w-[160px] truncate rounded-full border border-primary/35 bg-background/95 px-2.5 py-0.5 font-mono text-[10px] font-medium text-foreground shadow-md backdrop-blur">
              {loading
                ? '思考中…'
                : justReplied
                  ? '回答好啦，点我看！'
                  : petQuestion && !petQuestion.answered
                    ? '答题前也能问我考点哦'
                    : '有不懂的随时点我！'}
            </span>
          )}

          {/* 星玲原画本体 */}
          <div className="relative h-[74px] w-[70px] drop-shadow-[0_6px_14px_rgba(109,40,217,0.28)] md:h-[92px] md:w-[86px]">
            <img
              src={petSprite}
              alt="星玲桌宠"
              draggable={false}
              className="h-full w-full object-contain pointer-events-none"
            />
            {petQuestion && !petOpen && (
              <span
                className={cn(
                  'absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-background text-[9px] font-bold text-white shadow',
                  petQuestion.answered ? 'bg-primary' : 'bg-emerald-500',
                )}
                title={petQuestion.answered ? '已关联本题解析' : '已关联本题（防剧透模式）'}
              >
                {petQuestion.answered ? 'AI' : '?'}
              </span>
            )}
          </div>

          {/* 脚下精致名牌 */}
          <span className="-mt-1 rounded-full border border-primary/30 bg-background/90 px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground shadow-sm backdrop-blur">
            星玲
          </span>
        </button>
        </div>
      )}
    </>
  )
}
