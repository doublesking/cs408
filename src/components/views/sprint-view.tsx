'use client'

import * as React from 'react'
import {
  Activity,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  Play,
  RefreshCw,
  Target,
  Timer,
  Zap,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { NoteBlocks } from '@/components/note-blocks'
import { QUESTIONS, ALL_MAP } from '@/data'
import { NOTE_CATEGORIES, chapterQuestions } from '@/data/notes'
import type { NoteChapter } from '@/data/notes/types'
import { SUBJECTS } from '@/data/types'
import type { SubjectCode, Question } from '@/data/types'
import { useProgress, useUI, isWrongEntry, isInReviewQueue, isReviewDue } from '@/lib/store'
import type { QRecord } from '@/lib/store'
import { cn } from '@/lib/utils'

interface SprintDay {
  day: number
  label: string
  title: string
  subject?: SubjectCode
  scoreHint: string
  strategy: string
  focusTip: string
}

const SPRINT_DAYS: SprintDay[] = [
  {
    day: 1,
    label: 'Day 1',
    title: '数据结构',
    subject: 'ds',
    scoreHint: '45 分 · 性价比最高',
    strategy: '上午速读+挖空强记核心章节，每章立刻刷 15-20 道近 10 年单选；下午过 42 题手算与 41 题暴力保底模板；晚上清零当天错题。',
    focusTip: '必保：树与二叉树、图（Dijkstra/拓扑/关键路径）、查找（BST/AVL/B树/散列ASL）、八大排序稳定性与复杂度。',
  },
  {
    day: 2,
    label: 'Day 2',
    title: '组成原理',
    subject: 'co',
    scoreHint: '45 分 · 计算套路固定',
    strategy: '死抓数据表示（补码/IEEE 754）、Cache 拆位与命中率、寻址方式、指令流水线冒险四大块；CPU 微程序先抓高频概念题。',
    focusTip: '必保：IEEE 754 机器数↔真值、Cache 组相联拆位与主存扩展、相对寻址、流水线吞吐率与三大冒险。',
  },
  {
    day: 3,
    label: 'Day 3',
    title: '操作系统',
    subject: 'os',
    scoreHint: '35 分 · 套路最稳提分快',
    strategy: '把 PV 信号量四大模型、死锁与银行家算法、分页地址变换（TLB+多级页表）与页面置换（LRU/CLOCK）刷成条件反射。',
    focusTip: '必保：进程状态转换与调度指标、PV 互斥同步顺序、页面置换模拟、混合索引最大文件计算与磁盘调度。',
  },
  {
    day: 4,
    label: 'Day 4',
    title: '计算机网络',
    subject: 'cn',
    scoreHint: '25 分 · 范围小极易拿高分',
    strategy: '范围最集中！重点拿满 8 道单选（16 分）+ 47 题大题（9 分），晚上统一复盘 Day 1–4 累计错题。',
    focusTip: '必保：信道利用率与 CSMA/CD 最小帧长、交换机自学习、子网划分/VLSM/IP分片、TCP 序号确认号与拥塞窗口演化。',
  },
  {
    day: 5,
    label: 'Day 5',
    title: '模考与公式总攻',
    scoreHint: '150 分 · 实战 + 错题清零',
    strategy: '上午限时 180 分钟整卷实战（建议 2026/2025 真题或模拟卷十）；下午清空全部错题；晚上只背核心公式速查卡与选择易错点。',
    focusTip: '考场铁律：40 道单选控制在 60-70 分钟内，41 题写不出最优解直接暴力法保底 8-10 分！',
  },
]

const CORE_SUBJECTS: SubjectCode[] = ['ds', 'co', 'os', 'cn']

/** 智能挑选刷分题序：错题优先 → 近10年未做 → 更早未做 → 近10年复刷 */
function pickSmartSprintQids(
  pool: Question[],
  records: Record<string, QRecord>,
  limit = 20,
): string[] {
  const rank = (q: Question): number => {
    const rec = records[q.id]
    const recent = q.year >= 2017 || q.year === 0
    if (rec && isWrongEntry(rec)) return 0
    if (!rec && recent) return 1
    if (!rec) return 2
    if (recent) return 3
    return 4
  }
  return [...pool]
    .sort((a, b) => {
      const ra = rank(a)
      const rb = rank(b)
      if (ra !== rb) return ra - rb
      return b.year - a.year
    })
    .slice(0, limit)
    .map((q) => q.id)
}

export function SprintView() {
  const records = useProgress((s) => s.records)
  const learnedChapters = useProgress((s) => s.learnedChapters)
  const toggleChapterLearned = useProgress((s) => s.toggleChapterLearned)
  const startPractice = useUI((s) => s.startPractice)
  const openNoteChapter = useUI((s) => s.openNoteChapter)
  const setView = useUI((s) => s.setView)

  const [activeDay, setActiveDay] = React.useState(1)
  const [expandedId, setExpandedId] = React.useState<string | null>(null)
  const [cloze, setCloze] = React.useState(true)

  const currentDay = SPRINT_DAYS.find((d) => d.day === activeDay) ?? SPRINT_DAYS[0]

  // 统计全局冲刺进度
  const allCoreChapters = React.useMemo(
    () =>
      NOTE_CATEGORIES.filter((c) => CORE_SUBJECTS.includes(c.id as SubjectCode)).flatMap(
        (c) => c.chapters,
      ),
    [],
  )
  const learnedCount = allCoreChapters.filter((ch) => (learnedChapters[ch.id] ?? 0) > 0).length

  const recentSingles = React.useMemo(
    () => QUESTIONS.filter((q) => q.year >= 2017 && q.type === 'single'),
    [],
  )
  const recentDone = recentSingles.filter((q) => Boolean(records[q.id])).length
  const recentAcc = React.useMemo(() => {
    let c = 0
    let a = 0
    recentSingles.forEach((q) => {
      const r = records[q.id]
      if (!r) return
      c += r.correct
      a += r.correct + r.wrong
    })
    return a > 0 ? Math.round((c / a) * 100) : null
  }, [recentSingles, records])

  const wrongQids = React.useMemo(
    () =>
      Object.entries(records)
        .filter(([, r]) => isWrongEntry(r))
        .sort((a, b) => b[1].lastAt - a[1].lastAt)
        .map(([qid]) => qid),
    [records],
  )

  const reviewQueueQids = React.useMemo(
    () =>
      Object.entries(records)
        .filter(([, r]) => isInReviewQueue(r))
        .sort((a, b) => (a[1].reviewDueAt ?? 0) - (b[1].reviewDueAt ?? 0))
        .map(([qid]) => qid),
    [records],
  )

  const reviewDueQids = React.useMemo(
    () => reviewQueueQids.filter((qid) => isReviewDue(records[qid])),
    [reviewQueueQids, records],
  )

  // 四科实时诊断（红/黄/绿灯）
  const subjectDiagnosis = React.useMemo(
    () =>
      CORE_SUBJECTS.map((code) => {
        let a = 0
        let c = 0
        Object.entries(records).forEach(([qid, r]) => {
          if (ALL_MAP.get(qid)?.subject !== code) return
          a += r.correct + r.wrong
          c += r.correct
        })
        const acc = a > 0 ? Math.round((c / a) * 100) : null
        return { code, answered: a, acc }
      }),
    [records],
  )

  // 20 题 10 分钟四科摸底诊断（DS 6 / CO 6 / OS 5 / CN 3，近 10 年单选优先未做）
  const startDiagnostic20 = () => {
    const quota: Record<SubjectCode, number> = { ds: 6, co: 6, os: 5, cn: 3 }
    const picked: string[] = []
    for (const code of CORE_SUBJECTS) {
      const pool = QUESTIONS.filter(
        (q) => q.subject === code && q.type === 'single' && q.year >= 2017,
      )
      const unanswered = pool.filter((q) => !records[q.id])
      const source = unanswered.length >= quota[code] ? unanswered : pool
      const shuffled = [...source].sort(() => Math.random() - 0.5).slice(0, quota[code])
      picked.push(...shuffled.map((q) => q.id))
    }
    if (picked.length > 0) {
      startPractice({
        qids: picked,
        title: '20 题 10 分钟四科极速摸底诊断',
      })
    }
  }

  const activeCategory = React.useMemo(() => {
    if (currentDay.subject) {
      return NOTE_CATEGORIES.find((c) => c.id === currentDay.subject)
    }
    return NOTE_CATEGORIES.find((c) => c.id === 'trends')
  }, [currentDay])

  const subjectWrongQids = React.useMemo(() => {
    if (!currentDay.subject) return wrongQids
    return wrongQids.filter((qid) => ALL_MAP.get(qid)?.subject === currentDay.subject)
  }, [wrongQids, currentDay.subject])

  const startSubjectSprint = (onlySingle: boolean) => {
    if (!currentDay.subject) return
    const pool = QUESTIONS.filter(
      (q) =>
        q.subject === currentDay.subject &&
        q.year >= 2017 &&
        (onlySingle ? q.type === 'single' : q.type === 'application'),
    )
    const qids = pickSmartSprintQids(pool, records, onlySingle ? 20 : 10)
    if (qids.length === 0) return
    startPractice({
      qids,
      title: `${currentDay.label} · ${SUBJECTS[currentDay.subject].name}近10年${onlySingle ? '单选' : '大题'}冲刺`,
    })
  }

  return (
    <div className="flex flex-col gap-6">
      {/* ============ 页头 ============ */}
      <header className="flex flex-col gap-2">
        <p className="font-mono text-xs text-primary">$ 408lab sprint --days=5 --mode=score</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">五天刷分冲刺 · 学练并行</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              记知识点（挖空主动回忆）与刷近 10 年真题同屏闭环，每过一章立刻刷题固化，晚上错题清零。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="https://lucent-kheer-af0ac0.netlify.app"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 font-mono text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
            >
              <ExternalLink className="h-3.5 w-3.5 text-primary" />
              Struct-Viz 动画演练
            </a>
            <Button
              type="button"
              variant={cloze ? 'default' : 'outline'}
              size="sm"
              className="gap-1.5 font-mono text-xs"
              onClick={() => setCloze((v) => !v)}
            >
              {cloze ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              背诵挖空：{cloze ? '已开启' : '已关闭'}
            </Button>
          </div>
        </div>
      </header>

      {/* ============ 20 题摸底诊断 + 四科红绿灯 ============ */}
      <Card className="border-amber-500/30 bg-amber-500/[0.04] p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-amber-600 dark:text-amber-400">
              <Activity className="h-3.5 w-3.5" />
              摸底诊断 · 四科实时战力红绿灯
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {subjectDiagnosis.map(({ code, answered, acc }) => (
                <span
                  key={code}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px]',
                    acc === null
                      ? 'border-border bg-card text-muted-foreground'
                      : acc >= 75
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : acc >= 55
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                          : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300',
                  )}
                >
                  {SUBJECTS[code].name}
                  <b>{acc !== null ? `${acc}%` : '未测'}</b>
                  {answered > 0 && <span className="opacity-70">({answered}题)</span>}
                </span>
              ))}
            </div>
          </div>
          <Button size="sm" variant="outline" className="gap-1.5 font-semibold" onClick={startDiagnostic20}>
            <Activity className="h-3.5 w-3.5 text-amber-500" />
            开始 20 题极速摸底
          </Button>
        </div>
      </Card>

      {/* ============ 冲刺总进度条 ============ */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="bg-card/90 p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>四科章节打卡</span>
            <span className="font-mono font-semibold text-foreground tabular-nums">
              {learnedCount}/{allCoreChapters.length}
            </span>
          </div>
          <Progress value={(learnedCount / Math.max(1, allCoreChapters.length)) * 100} className="mt-2 h-1.5" />
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            勾完一章立刻刷本节真题，强化提取记忆
          </p>
        </Card>

        <Card className="bg-card/90 p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>近10年真题单选（17-26）</span>
            <span className="font-mono font-semibold text-foreground tabular-nums">
              {recentDone}/{recentSingles.length}
              {recentAcc !== null ? ` · ${recentAcc}%` : ''}
            </span>
          </div>
          <Progress value={(recentDone / Math.max(1, recentSingles.length)) * 100} className="mt-2 h-1.5" />
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            400 道高频单选，刷分核心基本盘
          </p>
        </Card>

        <Card className="flex items-center justify-between gap-3 bg-card/90 p-4">
          <div>
            <p className="text-xs text-muted-foreground">待清零错题</p>
            <p className="mt-1 font-mono text-2xl font-bold text-rose-600 dark:text-rose-400 tabular-nums">
              {wrongQids.length}
            </p>
            <p className="text-[11px] text-muted-foreground">每晚务必重练至 0</p>
          </div>
          <Button
            size="sm"
            variant={wrongQids.length > 0 ? 'destructive' : 'outline'}
            disabled={wrongQids.length === 0}
            className="gap-1.5 shrink-0"
            onClick={() => startPractice({ qids: wrongQids.slice(0, 30), title: '五天冲刺 · 错题清零' })}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            清错题
          </Button>
        </Card>

        <Card className="flex items-center justify-between gap-3 bg-card/90 p-4">
          <div>
            <p className="text-xs text-muted-foreground">二段回炉复查</p>
            <p className="mt-1 font-mono text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
              {reviewDueQids.length}
              <span className="ml-1 text-xs font-normal text-muted-foreground">
                /{reviewQueueQids.length}
              </span>
            </p>
            <p className="text-[11px] text-muted-foreground">错题重对 4h 后再对毕业</p>
          </div>
          <Button
            size="sm"
            variant={reviewDueQids.length > 0 ? 'default' : 'outline'}
            disabled={reviewQueueQids.length === 0}
            className="gap-1.5 shrink-0"
            onClick={() =>
              startPractice({
                qids: (reviewDueQids.length > 0 ? reviewDueQids : reviewQueueQids).slice(0, 20),
                title: '二段回炉复查 · 巩固毕业',
              })
            }
          >
            <Clock className="h-3.5 w-3.5" />
            回炉刷
          </Button>
        </Card>
      </div>

      {/* ============ Day 1 - Day 5 切换栏 ============ */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {SPRINT_DAYS.map((d) => {
          const cat = NOTE_CATEGORIES.find((c) => c.id === (d.subject ?? 'trends'))
          const chs = cat?.chapters ?? []
          const doneChs = chs.filter((ch) => (learnedChapters[ch.id] ?? 0) > 0).length
          const isActive = d.day === activeDay
          return (
            <button
              key={d.day}
              type="button"
              onClick={() => {
                setActiveDay(d.day)
                setExpandedId(null)
              }}
              className={cn(
                'flex flex-col items-start rounded-xl border p-3 text-left transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isActive
                  ? 'border-primary bg-primary/10 shadow-sm'
                  : 'border-border bg-card/80 hover:border-primary/40',
              )}
            >
              <div className="flex w-full items-center justify-between">
                <span className={cn('font-mono text-xs font-bold', isActive ? 'text-primary' : 'text-muted-foreground')}>
                  {d.label}
                </span>
                <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                  {doneChs}/{chs.length}
                </span>
              </div>
              <span className="mt-1 text-sm font-semibold">{d.title}</span>
              <span className="mt-0.5 text-[11px] text-muted-foreground">{d.scoreHint.split('·')[0].trim()}</span>
            </button>
          )
        })}
      </div>

      {/* ============ 当日作战策略卡片 ============ */}
      <Card className="border-primary/30 bg-primary/[0.04] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-primary" />
              <h2 className="text-lg font-bold">
                {currentDay.label} · {currentDay.title}
              </h2>
              <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-[11px] text-primary">
                {currentDay.scoreHint}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-foreground/85">{currentDay.strategy}</p>
            <p className="text-xs leading-relaxed text-muted-foreground">{currentDay.focusTip}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            {currentDay.subject ? (
              <>
                <Button size="sm" className="gap-1.5 font-semibold" onClick={() => startSubjectSprint(true)}>
                  <Zap className="h-3.5 w-3.5" />
                  刷近10年单选 (20题)
                </Button>
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => startSubjectSprint(false)}>
                  <Target className="h-3.5 w-3.5" />
                  刷近10年大题
                </Button>
                {subjectWrongQids.length > 0 && (
                  <Button
                    size="sm"
                    variant="destructive"
                    className="gap-1.5"
                    onClick={() =>
                      startPractice({
                        qids: subjectWrongQids,
                        title: `${SUBJECTS[currentDay.subject!].name} · 错题清零`,
                      })
                    }
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    本科错题 ({subjectWrongQids.length})
                  </Button>
                )}
              </>
            ) : (
              <>
                <Button size="sm" className="gap-1.5 font-semibold" onClick={() => setView('exam')}>
                  <Timer className="h-3.5 w-3.5" />
                  去整卷模考 (180分钟)
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={wrongQids.length === 0}
                  className="gap-1.5"
                  onClick={() => startPractice({ qids: wrongQids, title: '考前全库错题清零' })}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  清空全部错题 ({wrongQids.length})
                </Button>
              </>
            )}
          </div>
        </div>
      </Card>

      {/* ============ 章节学练并行列表 ============ */}
      {activeCategory && (
        <div className="flex flex-col gap-3">
          {activeCategory.chapters.map((ch, idx) => (
            <SprintChapterCard
              key={ch.id}
              index={idx + 1}
              chapter={ch}
              catId={activeCategory.id}
              learned={(learnedChapters[ch.id] ?? 0) > 0}
              expanded={expandedId === ch.id}
              cloze={cloze}
              records={records}
              onToggleLearned={() => toggleChapterLearned(ch.id)}
              onToggleExpand={() => setExpandedId((cur) => (cur === ch.id ? null : ch.id))}
              onOpenFullNote={() => openNoteChapter(ch.id)}
              onStartChapterPractice={(onlySingle) => {
                const matched = chapterQuestions(ch, activeCategory.id, { onlySingle })
                const fallback =
                  matched.length > 0
                    ? matched
                    : chapterQuestions(ch, activeCategory.id, { includeAllSources: true, onlySingle })
                const qids = pickSmartSprintQids(fallback, records, onlySingle ? 20 : 12)
                if (qids.length > 0) {
                  startPractice({
                    qids,
                    title: `学练闭环 · ${ch.title}`,
                  })
                }
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function SprintChapterCard({
  index,
  chapter,
  catId,
  learned,
  expanded,
  cloze,
  records,
  onToggleLearned,
  onToggleExpand,
  onOpenFullNote,
  onStartChapterPractice,
}: {
  index: number
  chapter: NoteChapter
  catId: string
  learned: boolean
  expanded: boolean
  cloze: boolean
  records: Record<string, QRecord>
  onToggleLearned: () => void
  onToggleExpand: () => void
  onOpenFullNote: () => void
  onStartChapterPractice: (onlySingle: boolean) => void
}) {
  const realAll = React.useMemo(() => chapterQuestions(chapter, catId), [chapter, catId])
  const realSingles = React.useMemo(
    () => realAll.filter((q) => q.type === 'single'),
    [realAll],
  )
  const doneCount = realAll.filter((q) => Boolean(records[q.id])).length
  const wrongCount = realAll.filter((q) => isWrongEntry(records[q.id])).length
  const recentCount = realAll.filter((q) => q.year >= 2017).length

  return (
    <Card
      className={cn(
        'bg-card/90 transition-colors',
        learned && 'border-emerald-500/40 bg-emerald-500/[0.03]',
      )}
    >
      <div className="p-4">
        <div className="flex flex-wrap items-start gap-3">
          <button
            type="button"
            onClick={onToggleLearned}
            aria-label={learned ? '取消本章已掌握标记' : '标记本章已掌握'}
            className="mt-0.5 shrink-0 text-muted-foreground transition-colors hover:text-primary"
          >
            {learned ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-500" />
            ) : (
              <Circle className="h-5 w-5" />
            )}
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground">#{String(index).padStart(2, '0')}</span>
              <h3 className={cn('font-semibold', learned && 'text-emerald-700 dark:text-emerald-300')}>
                {chapter.title}
              </h3>
              <span className="font-mono text-[11px] text-muted-foreground">约 {chapter.minutes}m</span>
              {realAll.length > 0 && (
                <span className="rounded-full border border-border bg-muted/60 px-2 py-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                  真题 {doneCount}/{realAll.length}（近10年 {recentCount}）
                </span>
              )}
              {wrongCount > 0 && (
                <span className="rounded-full border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 font-mono text-[11px] text-rose-600 dark:text-rose-400">
                  待清错题 {wrongCount}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{chapter.brief}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={expanded ? 'secondary' : 'outline'}
              className="h-8 gap-1 text-xs"
              onClick={onToggleExpand}
            >
              <BookOpen className="h-3.5 w-3.5" />
              {expanded ? '收起笔记' : '速记 / 挖空'}
              {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </Button>

            {realSingles.length > 0 && (
              <Button
                type="button"
                size="sm"
                className="h-8 gap-1 text-xs font-semibold"
                onClick={() => onStartChapterPractice(true)}
              >
                <Play className="h-3.5 w-3.5" />
                直刷本节单选
              </Button>
            )}

            {realAll.length > realSingles.length && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 gap-1 text-xs"
                onClick={() => onStartChapterPractice(false)}
              >
                含大题刷
              </Button>
            )}
          </div>
        </div>
      </div>

      {expanded && (
        <div className="border-t bg-muted/20 px-4 py-5 sm:px-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card/80 px-3 py-2 text-xs">
            <span className="text-muted-foreground">
              {cloze
                ? '背诵挖空模式已开启：先在脑中回想遮罩里的核心结论，再点击验证。'
                : '当前为普通阅读模式，点击右上角「背诵挖空」可切换自测。'}
            </span>
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={onOpenFullNote}>
                在完整笔记页打开
              </Button>
              <Button
                type="button"
                size="sm"
                variant={learned ? 'secondary' : 'default'}
                className="h-7 text-xs"
                onClick={onToggleLearned}
              >
                {learned ? '✓ 本章已打卡' : '学完打卡'}
              </Button>
            </div>
          </div>

          <NoteBlocks blocks={chapter.blocks} cloze={cloze} />

          {realSingles.length > 0 && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
              <div>
                <p className="text-sm font-semibold">看完立刻检验：直刷「{chapter.title}」真题</p>
                <p className="text-xs text-muted-foreground">
                  优先推送错题与近 10 年未做真题（每次最多 20 题），学完马上固化记忆。
                </p>
              </div>
              <Button size="sm" className="gap-1.5 font-semibold" onClick={() => onStartChapterPractice(true)}>
                <Play className="h-3.5 w-3.5" />
                马上开刷
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}
