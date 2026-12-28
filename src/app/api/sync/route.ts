import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'

/**
 * 云同步：客户端上传本地进度（records / daily / exams / favorites），
 * 服务端逐字段合并后返回全量结果，客户端以返回值替换本地。
 *
 * 合并规则（与本地记录语义一致）：
 * - records：按题号取 lastAt 更新的一条
 * - daily：同一日期取更大的计数
 * - exams：按 id 取 ts 更新的一条
 * - favorites：按题号逐条合并——fav 取 ts 更新的一方，note 取 noteAt 更新的一方
 * - force=true 时整体覆盖（用于「清空数据」）
 */

const QRecord = z.object({
  attempts: z.number().int().nonnegative(),
  correct: z.number().int().nonnegative(),
  wrong: z.number().int().nonnegative(),
  lastResult: z.enum(['correct', 'wrong', 'mastered', 'unmastered']),
  lastAt: z.number(),
  streak: z.number().int().nonnegative().optional(),
  reviewDueAt: z.number().nonnegative().optional(),
})

const ExamRecord = z.object({
  id: z.string(),
  ts: z.number(),
  label: z.string(),
  total: z.number(),
  correct: z.number(),
  score: z.number().optional(),
  scoreMax: z.number().optional(),
  durationSec: z.number(),
  perSubject: z.record(z.string(), z.object({ c: z.number(), t: z.number() })).optional(),
})

const FavEntry = z.object({
  fav: z.boolean(),
  ts: z.number(),
  note: z.string().max(4000),
  noteAt: z.number(),
})

const ActivePractice = z.object({
  qids: z.array(z.string()).max(200),
  title: z.string().max(200),
  idx: z.number().int().nonnegative(),
  answers: z.record(z.string(), z.enum(['correct', 'wrong'])),
  selected: z.record(z.string(), z.string()).optional().default({}),
  startedAt: z.number(),
  updatedAt: z.number(),
})

const ActiveExam = z.object({
  qids: z.array(z.string()).max(100),
  label: z.string().max(200),
  durationSec: z.number().int().nonnegative(),
  fullPaper: z.boolean(),
  recordId: z.string().max(100),
  idx: z.number().int().nonnegative(),
  answers: z.record(z.string(), z.string()),
  drafts: z.record(z.string(), z.string().max(12000)),
  marked: z.array(z.string()).max(100),
  remain: z.number().int().nonnegative(),
  updatedAt: z.number(),
})

const ActiveSessions = z.object({
  practice: ActivePractice.nullable().optional().default(null),
  practiceUpdatedAt: z.number().nonnegative().optional().default(0),
  exam: ActiveExam.nullable().optional().default(null),
  examUpdatedAt: z.number().nonnegative().optional().default(0),
})

const EMPTY_ACTIVE_SESSIONS: z.infer<typeof ActiveSessions> = {
  practice: null,
  practiceUpdatedAt: 0,
  exam: null,
  examUpdatedAt: 0,
}

const Body = z.object({
  ownerId: z.string().min(1),
  records: z.record(z.string(), QRecord),
  daily: z.record(z.string(), z.number()),
  exams: z.array(ExamRecord),
  favorites: z.record(z.string(), FavEntry).optional().default({}),
  learnedChapters: z.record(z.string(), z.number()).optional().default({}),
  activeSessions: ActiveSessions.optional().default(EMPTY_ACTIVE_SESSIONS),
  force: z.boolean().optional(),
})

function mergeRecords(
  a: Record<string, z.infer<typeof QRecord>>,
  b: Record<string, z.infer<typeof QRecord>>,
) {
  const out: Record<string, z.infer<typeof QRecord>> = { ...a }
  for (const [k, v] of Object.entries(b)) {
    const prev = out[k]
    if (!prev || v.lastAt >= prev.lastAt) out[k] = v
  }
  return out
}

function mergeDaily(a: Record<string, number>, b: Record<string, number>) {
  const out: Record<string, number> = { ...a }
  for (const [k, v] of Object.entries(b)) out[k] = Math.max(out[k] ?? 0, v)
  return out
}

function mergeExams(a: z.infer<typeof ExamRecord>[], b: z.infer<typeof ExamRecord>[]) {
  const map = new Map<string, z.infer<typeof ExamRecord>>()
  for (const e of [...a, ...b]) {
    const prev = map.get(e.id)
    if (!prev || e.ts >= prev.ts) map.set(e.id, e)
  }
  return [...map.values()].sort((x, y) => x.ts - y.ts).slice(-200)
}

function mergeFavorites(
  a: Record<string, z.infer<typeof FavEntry>>,
  b: Record<string, z.infer<typeof FavEntry>>,
) {
  const out: Record<string, z.infer<typeof FavEntry>> = { ...a }
  for (const [k, v] of Object.entries(b)) {
    const prev = out[k]
    if (!prev) {
      out[k] = v
      continue
    }
    // 收藏状态：以更晚的切换为准；备注：以更晚的编辑为准（两条独立时间线）
    const favFrom = v.ts >= prev.ts ? v : prev
    const noteFrom = v.noteAt >= prev.noteAt ? v : prev
    out[k] = {
      fav: favFrom.fav,
      ts: Math.max(v.ts, prev.ts),
      note: noteFrom.note,
      noteAt: Math.max(v.noteAt, prev.noteAt),
    }
  }
  return out
}

function mergeActiveSessions(
  a: z.infer<typeof ActiveSessions>,
  b: z.infer<typeof ActiveSessions>,
): z.infer<typeof ActiveSessions> {
  const useBPractice = (b.practiceUpdatedAt ?? 0) >= (a.practiceUpdatedAt ?? 0)
  const useBExam = (b.examUpdatedAt ?? 0) >= (a.examUpdatedAt ?? 0)
  return {
    practice: useBPractice ? b.practice : a.practice,
    practiceUpdatedAt: Math.max(a.practiceUpdatedAt ?? 0, b.practiceUpdatedAt ?? 0),
    exam: useBExam ? b.exam : a.exam,
    examUpdatedAt: Math.max(a.examUpdatedAt ?? 0, b.examUpdatedAt ?? 0),
  }
}

function parseActiveSessions(raw: string | null | undefined): z.infer<typeof ActiveSessions> {
  try {
    const parsed = ActiveSessions.safeParse(JSON.parse(raw || '{}'))
    return parsed.success ? parsed.data : EMPTY_ACTIVE_SESSIONS
  } catch {
    return EMPTY_ACTIVE_SESSIONS
  }
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  try {
    const parsed = Body.safeParse(await req.json())
    if (!parsed.success) {
      return NextResponse.json({ error: '数据格式不合法' }, { status: 400 })
    }
    // 其他标签页可能已切换账号。只按服务端会话授权，拒绝来自旧页面的进度。
    if (parsed.data.ownerId !== user.id) {
      return NextResponse.json({ error: '账号已切换，请刷新页面' }, { status: 409 })
    }
    const { records, daily, exams, favorites, learnedChapters, activeSessions, force } = parsed.data
    const existing = await db.syncState.findUnique({ where: { userId: user.id } })

    let nextRecords = records
    let nextDaily = daily
    let nextExams = exams
    let nextFavorites = favorites
    let nextLearned = learnedChapters
    let nextActive = activeSessions
    if (!force && existing) {
      const prev = {
        records: JSON.parse(existing.records || '{}') as Record<string, z.infer<typeof QRecord>>,
        daily: JSON.parse(existing.daily || '{}') as Record<string, number>,
        exams: JSON.parse(existing.exams || '[]') as z.infer<typeof ExamRecord>[],
        favorites: JSON.parse(existing.favorites || '{}') as Record<
          string,
          z.infer<typeof FavEntry>
        >,
        learnedChapters: JSON.parse(existing.learnedChapters || '{}') as Record<string, number>,
        activeSessions: parseActiveSessions(existing.activeSessions),
      }
      nextRecords = mergeRecords(prev.records, records)
      nextDaily = mergeDaily(prev.daily, daily)
      nextExams = mergeExams(prev.exams, exams)
      nextFavorites = mergeFavorites(prev.favorites, favorites)
      nextLearned = mergeDaily(prev.learnedChapters, learnedChapters)
      nextActive = mergeActiveSessions(prev.activeSessions, activeSessions)
    }

    await db.syncState.upsert({
      where: { userId: user.id },
      update: {
        records: JSON.stringify(nextRecords),
        daily: JSON.stringify(nextDaily),
        exams: JSON.stringify(nextExams),
        favorites: JSON.stringify(nextFavorites),
        learnedChapters: JSON.stringify(nextLearned),
        activeSessions: JSON.stringify(nextActive),
      },
      create: {
        userId: user.id,
        records: JSON.stringify(nextRecords),
        daily: JSON.stringify(nextDaily),
        exams: JSON.stringify(nextExams),
        favorites: JSON.stringify(nextFavorites),
        learnedChapters: JSON.stringify(nextLearned),
        activeSessions: JSON.stringify(nextActive),
      },
    })

    return NextResponse.json({
      records: nextRecords,
      daily: nextDaily,
      exams: nextExams,
      favorites: nextFavorites,
      learnedChapters: nextLearned,
      activeSessions: nextActive,
      syncedAt: Date.now(),
    })
  } catch (e) {
    console.error('[sync]', e)
    return NextResponse.json({ error: '同步失败，请稍后重试' }, { status: 500 })
  }
}

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 })
  const s = await db.syncState.findUnique({ where: { userId: user.id } })
  return NextResponse.json({
    records: s ? JSON.parse(s.records || '{}') : {},
    daily: s ? JSON.parse(s.daily || '{}') : {},
    exams: s ? JSON.parse(s.exams || '[]') : [],
    favorites: s ? JSON.parse(s.favorites || '{}') : {},
    learnedChapters: s ? JSON.parse(s.learnedChapters || '{}') : {},
    activeSessions: parseActiveSessions(s?.activeSessions),
    syncedAt: s?.updatedAt ? new Date(s.updatedAt).getTime() : 0,
  })
}
