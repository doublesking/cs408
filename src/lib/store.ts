'use client'

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { SubjectCode } from '@/data/types'

/* ---------------- 进度存储（localStorage 持久化） ---------------- */

export interface QRecord {
  attempts: number
  correct: number
  wrong: number
  /** 最近一次结果：单选对错 / 综合题自评 */
  lastResult: 'correct' | 'wrong' | 'mastered' | 'unmastered'
  lastAt: number
  /** 连续答对次数（用于冲刺二段复现：错题需连续答对 2 次才彻底毕业） */
  streak?: number
  /** 下次到期回炉复查时间戳（0 或未设表示已毕业/无需复查） */
  reviewDueAt?: number
}

export interface ExamRecord {
  id: string
  ts: number
  label: string
  total: number
  correct: number
  /** 预估得分：单选按 2 分/题；整卷含综合题自评分 */
  score?: number
  /** 满分：80（纯单选卷）或 150（整卷） */
  scoreMax?: number
  durationSec: number
  perSubject: Partial<Record<SubjectCode, { c: number; t: number }>>
}

/** 收藏条目：条目不物理删除（fav=false 即取消），便于多端同步合并 */
export interface FavEntry {
  fav: boolean
  /** 收藏状态最近一次变更时间（同步时决定 fav 以谁为准） */
  ts: number
  note: string
  /** 备注最近一次编辑时间（同步时决定 note 以谁为准） */
  noteAt: number
}

/** 进行中的刷题训练会话（刷新/切页/跨设备可原地恢复） */
export interface ActivePracticeSession {
  qids: string[]
  title: string
  idx: number
  answers: Record<string, 'correct' | 'wrong'>
  /** 单选题每题实际选择的选项字母 */
  selected: Record<string, string>
  startedAt: number
  updatedAt: number
}

/** 进行中的模拟考试会话（刷新/跨设备恢复答卷、草稿与剩余倒计时） */
export interface ActiveExamSession {
  qids: string[]
  label: string
  durationSec: number
  fullPaper: boolean
  recordId: string
  idx: number
  answers: Record<string, string>
  drafts: Record<string, string>
  marked: string[]
  remain: number
  updatedAt: number
}

export interface ActiveSessionsState {
  practice: ActivePracticeSession | null
  practiceUpdatedAt: number
  exam: ActiveExamSession | null
  examUpdatedAt: number
}

const EMPTY_ACTIVE_SESSIONS: ActiveSessionsState = {
  practice: null,
  practiceUpdatedAt: 0,
  exam: null,
  examUpdatedAt: 0,
}

interface ProgressState {
  pendingReset: boolean
  records: Record<string, QRecord>
  /** 'YYYY-MM-DD' -> 当日答题次数 */
  daily: Record<string, number>
  exams: ExamRecord[]
  /** 题目收藏 + 备注（qid -> 条目） */
  favorites: Record<string, FavEntry>
  /** 已掌握/打卡的笔记章节（chapterId -> 最近打卡时间戳，0 表示取消） */
  learnedChapters: Record<string, number>
  /** 进行中的刷题/模考会话（持久化 + 云端同步，防刷新丢失） */
  activeSessions: ActiveSessionsState
  submitAnswer: (qid: string, result: 'correct' | 'wrong') => void
  markApplication: (qid: string, mastered: boolean) => void
  markGraduated: (qid: string) => void
  addExam: (rec: Omit<ExamRecord, 'id' | 'ts'> & { id?: string }) => void
  updateExam: (id: string, patch: Partial<ExamRecord>) => void
  toggleFavorite: (qid: string) => void
  setNote: (qid: string, note: string) => void
  toggleChapterLearned: (chapterId: string) => void
  setActivePractice: (session: ActivePracticeSession | null) => void
  setActiveExam: (session: ActiveExamSession | null) => void
  importProgress: (data: {
    records?: Record<string, QRecord>
    daily?: Record<string, number>
    exams?: ExamRecord[]
    favorites?: Record<string, FavEntry>
    learnedChapters?: Record<string, number>
    activeSessions?: ActiveSessionsState
  }) => void
  resetAll: () => void
}

function todayKey(): string {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export const useProgress = create<ProgressState>()(
  persist(
    (set) => ({
      pendingReset: false,
      records: {},
      daily: {},
      exams: [],
      favorites: {},
      learnedChapters: {},
      activeSessions: EMPTY_ACTIVE_SESSIONS,
      submitAnswer: (qid, result) =>
        set((s) => {
          const now = Date.now()
          const prev = s.records[qid]
          const hadWrong = (prev?.wrong ?? 0) > 0
          let nextStreak = 0
          let nextDue = 0
          if (result === 'wrong') {
            nextStreak = 0
            nextDue = now
          } else if (hadWrong && (prev?.streak ?? 0) < 1) {
            // 错题首次重练答对：4 小时后回炉复查一次，防假性掌握
            nextStreak = 1
            nextDue = now + 4 * 60 * 60 * 1000
          } else {
            nextStreak = (prev?.streak ?? 0) + 1
            nextDue = 0
          }
          const rec: QRecord = {
            attempts: (prev?.attempts ?? 0) + 1,
            correct: (prev?.correct ?? 0) + (result === 'correct' ? 1 : 0),
            wrong: (prev?.wrong ?? 0) + (result === 'wrong' ? 1 : 0),
            lastResult: result,
            lastAt: now,
            streak: nextStreak,
            reviewDueAt: nextDue,
          }
          const key = todayKey()
          return {
            records: { ...s.records, [qid]: rec },
            daily: { ...s.daily, [key]: (s.daily[key] ?? 0) + 1 },
          }
        }),
      markApplication: (qid, mastered) =>
        set((s) => {
          const now = Date.now()
          const prev = s.records[qid]
          const hadWrong = (prev?.wrong ?? 0) > 0
          let nextStreak = 0
          let nextDue = 0
          if (!mastered) {
            nextStreak = 0
            nextDue = now
          } else if (hadWrong && (prev?.streak ?? 0) < 1) {
            nextStreak = 1
            nextDue = now + 4 * 60 * 60 * 1000
          } else {
            nextStreak = (prev?.streak ?? 0) + 1
            nextDue = 0
          }
          const rec: QRecord = {
            attempts: (prev?.attempts ?? 0) + 1,
            correct: (prev?.correct ?? 0) + (mastered ? 1 : 0),
            wrong: (prev?.wrong ?? 0) + (mastered ? 0 : 1),
            lastResult: mastered ? 'mastered' : 'unmastered',
            lastAt: now,
            streak: nextStreak,
            reviewDueAt: nextDue,
          }
          const key = todayKey()
          return {
            records: { ...s.records, [qid]: rec },
            daily: { ...s.daily, [key]: (s.daily[key] ?? 0) + 1 },
          }
        }),
      markGraduated: (qid) =>
        set((s) => {
          const prev = s.records[qid]
          if (!prev) return s
          return {
            records: {
              ...s.records,
              [qid]: {
                ...prev,
                correct: prev.correct + 1,
                attempts: prev.attempts + 1,
                lastResult: prev.lastResult === 'unmastered' ? 'mastered' : 'correct',
                lastAt: Date.now(),
                streak: 2,
                reviewDueAt: 0,
              },
            },
          }
        }),
      addExam: (rec) =>
        set((s) => ({
          exams: [
            ...s.exams,
            { ...rec, id: rec.id ?? `exam-${Date.now()}`, ts: Date.now() },
          ].slice(-50),
        })),
      updateExam: (id, patch) =>
        set((s) => ({
          exams: s.exams.map((e) => (e.id === id ? { ...e, ...patch } : e)),
        })),
      toggleFavorite: (qid) =>
        set((s) => {
          const prev = s.favorites[qid]
          return {
            favorites: {
              ...s.favorites,
              [qid]: { fav: !(prev?.fav ?? false), ts: Date.now(), note: prev?.note ?? '', noteAt: prev?.noteAt ?? 0 },
            },
          }
        }),
      setNote: (qid, note) =>
        set((s) => {
          const prev = s.favorites[qid]
          return {
            favorites: {
              ...s.favorites,
              [qid]: { fav: prev?.fav ?? false, ts: prev?.ts ?? 0, note, noteAt: Date.now() },
            },
          }
        }),
      toggleChapterLearned: (chapterId) =>
        set((s) => {
          const cur = s.learnedChapters[chapterId] ?? 0
          return {
            learnedChapters: {
              ...s.learnedChapters,
              [chapterId]: cur > 0 ? 0 : Date.now(),
            },
          }
        }),
      setActivePractice: (session) =>
        set((s) => {
          const now = Date.now()
          return {
            activeSessions: {
              ...s.activeSessions,
              practice: session ? { ...session, updatedAt: now } : null,
              practiceUpdatedAt: now,
            },
          }
        }),
      setActiveExam: (session) =>
        set((s) => {
          const now = Date.now()
          return {
            activeSessions: {
              ...s.activeSessions,
              exam: session ? { ...session, updatedAt: now } : null,
              examUpdatedAt: now,
            },
          }
        }),
      importProgress: (data) =>
        set((s) => ({
          records: data.records ? { ...s.records, ...data.records } : s.records,
          daily: data.daily ? { ...s.daily, ...data.daily } : s.daily,
          exams: data.exams ? [...s.exams, ...data.exams].slice(-50) : s.exams,
          favorites: data.favorites ? { ...s.favorites, ...data.favorites } : s.favorites,
          learnedChapters: data.learnedChapters
            ? { ...s.learnedChapters, ...data.learnedChapters }
            : s.learnedChapters,
          activeSessions: data.activeSessions ?? s.activeSessions,
        })),
      resetAll: () =>
        set({
          records: {},
          daily: {},
          exams: [],
          favorites: {},
          learnedChapters: {},
          activeSessions: EMPTY_ACTIVE_SESSIONS,
        }),
    }),
    {
      name: '408lab-progress-v1',
      // 登录状态确定后再恢复对应的本地进度。
      skipHydration: true,
    },
  ),
)

/* ---------------- UI 视图路由（单页多视图 + hash 同步） ---------------- */

export type ViewId =
  | 'home'
  | 'sprint'
  | 'questions'
  | 'practice'
  | 'exam'
  | 'wrong'
  | 'favorites'
  | 'notes'
  | 'stats'
  | 'about'

interface PracticeConfig {
  qids: string[]
  title: string
}

export interface PetQuestionContext {
  id: string
  topic: string
  subject: SubjectCode
  year: number
  origin?: string
  type: 'single' | 'application'
  question: string
  code?: { lang: string; text: string }
  options?: string[]
  /** 答题前为 false（防剧透模式），作答/复盘后为 true */
  answered: boolean
  userSelected?: string | null
  answer?: string
  explanation?: string
}

export interface PetChapterContext {
  id: string
  title: string
  brief: string
}

export interface PetPromptRequest {
  text: string
  ts: number
}

interface UIState {
  view: ViewId
  /** 从首页/错题本点开的题目详情 */
  focusQid: string | null
  /** 预置的刷题会话（错题重练等） */
  practicePreset: PracticeConfig | null
  /** 题库视图的科目预置筛选 */
  questionsSubject: SubjectCode | 'all' | null
  /** 题库视图的搜索预置（经验笔记考点跳转） */
  questionsKeyword: string | null
  /** 笔记视图的目标章节预置 */
  noteChapterPreset: string | null
  /** 常驻桌宠（星玲）弹窗开关与当前学习上下文 */
  petOpen: boolean
  petQuestion: PetQuestionContext | null
  petChapter: PetChapterContext | null
  petPromptRequest: PetPromptRequest | null
  setView: (v: ViewId) => void
  openQuestion: (qid: string) => void
  setFocus: (qid: string | null) => void
  startPractice: (cfg: PracticeConfig) => void
  consumePracticePreset: () => PracticeConfig | null
  openQuestionsWith: (subject: SubjectCode | 'all') => void
  openQuestionsSearch: (keyword: string) => void
  openNoteChapter: (chapterId: string) => void
  consumeQuestionsSubject: () => SubjectCode | 'all' | null
  consumeQuestionsKeyword: () => string | null
  consumeNoteChapterPreset: () => string | null
  setPetOpen: (open: boolean) => void
  setPetQuestion: (q: PetQuestionContext | null) => void
  setPetChapter: (ch: PetChapterContext | null) => void
  askPet: (promptText?: string) => void
  consumePetPrompt: () => PetPromptRequest | null
}

export const useUI = create<UIState>((set, get) => ({
  view: 'home',
  focusQid: null,
  practicePreset: null,
  questionsSubject: null,
  questionsKeyword: null,
  noteChapterPreset: null,
  petOpen: false,
  petQuestion: null,
  petChapter: null,
  petPromptRequest: null,
  setView: (v) => set({ view: v, focusQid: null }),
  openQuestion: (qid) => set({ view: 'questions', focusQid: qid }),
  setFocus: (qid) => set({ focusQid: qid }),
  startPractice: (cfg) => set({ view: 'practice', practicePreset: cfg, focusQid: null }),
  consumePracticePreset: () => {
    const p = get().practicePreset
    if (p) set({ practicePreset: null })
    return p
  },
  openQuestionsWith: (subject) => set({ view: 'questions', questionsSubject: subject, focusQid: null }),
  openQuestionsSearch: (keyword) =>
    set({ view: 'questions', questionsSubject: 'all', questionsKeyword: keyword, focusQid: null }),
  openNoteChapter: (chapterId) => set({ view: 'notes', noteChapterPreset: chapterId, focusQid: null }),
  consumeQuestionsSubject: () => {
    const v = get().questionsSubject
    if (v) set({ questionsSubject: null })
    return v
  },
  consumeQuestionsKeyword: () => {
    const v = get().questionsKeyword
    if (v) set({ questionsKeyword: null })
    return v
  },
  consumeNoteChapterPreset: () => {
    const v = get().noteChapterPreset
    if (v) set({ noteChapterPreset: null })
    return v
  },
  setPetOpen: (open) => set({ petOpen: open }),
  setPetQuestion: (q) => set({ petQuestion: q }),
  setPetChapter: (ch) => set({ petChapter: ch }),
  askPet: (promptText) =>
    set({
      petOpen: true,
      petPromptRequest: promptText ? { text: promptText, ts: Date.now() } : null,
    }),
  consumePetPrompt: () => {
    const p = get().petPromptRequest
    if (p) set({ petPromptRequest: null })
    return p
  },
}))

/* ---------------- 派生统计（供各视图复用） ---------------- */

export function accuracyOf(rec: QRecord | undefined): number | null {
  if (!rec || rec.correct + rec.wrong === 0) return null
  return rec.correct / (rec.correct + rec.wrong)
}

export function isWrongEntry(rec: QRecord | undefined): boolean {
  if (!rec) return false
  return (
    (rec.lastResult === 'wrong' || rec.lastResult === 'unmastered') &&
    rec.wrong > 0
  )
}

/** 错题已重练答对 1 次，处于二段回炉确认池（含已到期与等待冷却） */
export function isInReviewQueue(rec: QRecord | undefined): boolean {
  if (!rec || isWrongEntry(rec)) return false
  return rec.wrong > 0 && (rec.reviewDueAt ?? 0) > 0
}

/** 二段回炉池中已到期（间隔 ≥ 4 小时），应立刻复查确认 */
export function isReviewDue(rec: QRecord | undefined, now = Date.now()): boolean {
  if (!isInReviewQueue(rec)) return false
  return (rec?.reviewDueAt ?? 0) <= now
}

/** 是否已收藏（多视图复用） */
export function isFavorited(fav: FavEntry | undefined): boolean {
  return fav?.fav === true
}

/** 收藏的题号列表（按收藏时间倒序） */
export function favoritedQids(favorites: Record<string, FavEntry>): string[] {
  return Object.entries(favorites)
    .filter(([, f]) => f.fav)
    .sort((a, b) => b[1].ts - a[1].ts)
    .map(([qid]) => qid)
}
