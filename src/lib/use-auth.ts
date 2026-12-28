'use client'

import * as React from 'react'
import { create } from 'zustand'
import { useProgress, useUI } from '@/lib/store'

export interface AuthUser {
  id: string
  email: string
  name: string
}

export type SyncStatus = 'idle' | 'syncing' | 'ok' | 'error'

/**
 * 单文件离线版（file:// 协议）没有后端：
 * 账号与云同步请求全部短路，做题记录仍走 localStorage 本地持久化。
 */
export const OFFLINE_MODE =
  typeof window !== 'undefined' && window.location.protocol === 'file:'

interface AuthState {
  user: AuthUser | null
  ready: boolean
  syncStatus: SyncStatus
  lastSyncAt: number
  init: () => Promise<void>
  login: (email: string, password: string) => Promise<void>
  register: (email: string, name: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

async function api<T>(url: string, body?: unknown, keepalive = false): Promise<T> {
  if (OFFLINE_MODE) {
    throw new Error('离线单文件版不含后端服务，做题记录仍会保存在本地浏览器')
  }
  const res = await fetch(url, {
    keepalive,
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(data?.error || '请求失败，请稍后重试')
  return data
}

// 每次切换身份都丢弃旧请求的回调和定时任务。Cookie 变化由服务端再校验一次。
let generation = 0
let applying = false
let timer: ReturnType<typeof setTimeout> | null = null
let syncing = false
let queued = false

function cancelTimer() {
  if (timer) clearTimeout(timer)
  timer = null
}

async function activate(user: AuthUser | null) {
  const current = ++generation
  cancelTimer()
  syncing = queued = false
  applying = true
  try {
    // v1 没有记录所属账号，保留在游客区，用户可自行导出、导入。
    const name = user ? '408lab-progress-v1:user:' + user.id : '408lab-progress-v1'
    const storage = useProgress.persist
    if (storage) {
      storage.setOptions({
        name,
        // 只从空白状态恢复，绝不继承上一个账号的字段。
        merge: (saved) => ({ ...useProgress.getInitialState(), ...(saved ?? {}) }),
      })
      // Zustand 的 localStorage 适配器同步恢复。
      void storage.rehydrate()
      if (!storage.hasHydrated()) useProgress.setState(useProgress.getInitialState(), true)
    } else {
      useProgress.setState(useProgress.getInitialState(), true)
    }
    useUI.setState({ ...useUI.getInitialState(), view: useUI.getState().view }, true)
    useAuth.setState({ user, ready: true, syncStatus: 'idle', lastSyncAt: 0 })
  } finally {
    applying = false
  }
  if (user) await sync(current)
}

export const useAuth = create<AuthState>(() => ({
  user: null,
  ready: false,
  syncStatus: 'idle',
  lastSyncAt: 0,
  init: async () => {
    if (OFFLINE_MODE) return activate(null)
    const current = generation
    const res = await api<{ user: AuthUser | null }>('/api/auth/me').catch(() => ({ user: null }))
    if (current === generation) await activate(res.user)
  },
  login: async (email, password) => {
    const { user } = await api<{ user: AuthUser }>('/api/auth/login', { email, password })
    await activate(user)
  },
  register: async (email, name, password) => {
    const { user } = await api<{ user: AuthUser }>('/api/auth/register', { email, name, password })
    await activate(user)
  },
  logout: async () => {
    await api('/api/auth/logout', {}).catch(() => undefined)
    await activate(null)
  },
}))

function snapshot() {
  const { records, daily, exams, favorites, learnedChapters, activeSessions } = useProgress.getState()
  return { records, daily, exams, favorites, learnedChapters, activeSessions }
}

// 登录合并、自动保存、清空和页面隐藏共用同一条队列，避免旧请求覆盖清空结果。
async function sync(current: number, keepalive = false): Promise<void> {
  const { user } = useAuth.getState()
  if (!user || current !== generation || applying) return
  if (syncing) {
    queued = true
    return
  }
  syncing = true
  useAuth.setState({ syncStatus: 'syncing' })
  const before = useProgress.getState()
  try {
    const res = await api<ReturnType<typeof snapshot> & { syncedAt: number }>(
      '/api/sync',
      { ...snapshot(), ownerId: user.id, force: before.pendingReset },
      keepalive,
    )
    if (current !== generation) return
    applying = true
    try {
      // 请求期间有新作答或清空时，等待下一次同步，保留本地新进度。
      if (useProgress.getState() === before) {
        const { records, daily, exams, favorites, learnedChapters, activeSessions } = res
        useProgress.setState({
          records, daily, exams, favorites, learnedChapters, activeSessions, pendingReset: false,
        })
      } else {
        queued = true
      }
    } finally {
      applying = false
    }
    useAuth.setState({ syncStatus: 'ok', lastSyncAt: res.syncedAt || Date.now() })
  } catch {
    if (current === generation) useAuth.setState({ syncStatus: 'error' })
  } finally {
    if (current === generation) {
      syncing = false
      if (queued) {
        queued = false
        cancelTimer()
        await sync(current, document.visibilityState === 'hidden')
      }
    }
  }
}

export function schedulePush(): void {
  if (!useAuth.getState().user || applying) return
  cancelTimer()
  timer = setTimeout(() => {
    timer = null
    void sync(generation)
  }, 800)
}

function flushKeepalive(): void {
  if (!timer && !useProgress.getState().pendingReset) return
  cancelTimer()
  void sync(generation, true)
}

export function forcePush(): void {
  if (!useAuth.getState().user) return
  // 在服务端确认前保留标记，网络失败、刷新或重新登录后仍优先覆盖。
  useProgress.setState({ pendingReset: true })
  cancelTimer()
  void sync(generation)
}

export function useSyncBridge(): void {
  React.useEffect(() => {
    void useAuth.getState().init()
    const unsub = useProgress.subscribe(() => {
      if (!applying) schedulePush()
    })
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushKeepalive()
    }
    const onPageHide = () => flushKeepalive()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      unsub()
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [])
}
