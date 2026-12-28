// Node 24. Exercise the actual Zustand stores and /api/sync with an in-memory session and DB.
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const cache = new Map()
const rows = new Map()
const requests = []
globalThis.window = {
  location: { protocol: 'https:' },
  localStorage: {
    setItem: (k, v) => cache.set(k, v),
    getItem: (k) => cache.get(k) ?? null,
    removeItem: (k) => cache.delete(k),
  },
}
Object.defineProperty(globalThis, 'localStorage', { value: window.localStorage, configurable: true })
globalThis.document = { visibilityState: 'visible' }
let user = null
let pause
globalThis.testSession = async () => user
globalThis.testDb = {
  syncState: {
    findUnique: async ({ where }) => rows.get(where.userId),
    upsert: async ({ where, create, update }) =>
      rows.set(where.userId, rows.has(where.userId) ? update : create),
  },
}

const mocks = {
  '@/lib/auth': 'export const getSessionUser = globalThis.testSession',
  '@/lib/db': 'export const db = globalThis.testDb',
  'next/server': 'export const NextResponse = Response; export class NextRequest {}',
}
registerHooks({
  resolve(id, ctx, next) {
    if (Object.hasOwn(mocks, id))
      return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(mocks[id]) }
    if (id === '@/lib/store') return next(new URL('../src/lib/store.ts', import.meta.url).href, ctx)
    return next(id, ctx)
  },
})

const { POST } = await import('../src/app/api/sync/route.ts')
const { useAuth, forcePush } = await import('../src/lib/use-auth.ts')
const { useProgress } = await import('../src/lib/store.ts')
const send = (body) => POST({ json: async () => body })
globalThis.fetch = async (url, options) => {
  const body = JSON.parse(options.body ?? '{}')
  if (url === '/api/sync') {
    requests.push(body)
    const wait = pause
    pause = undefined
    if (wait) await wait()
    return send(body)
  }
  if (url === '/api/auth/logout') user = null
  if (url === '/api/auth/login' || url === '/api/auth/register') user = { id: body.email }
  return Response.json({ user })
}
const auth = useAuth.getState
const progress = useProgress.getState

test('guest, login, logout and registration keep separate data', async () => {
  await auth().init()
  progress().setNote('guest', 'offline')
  await auth().login('a', '')
  assert.deepEqual(requests.at(-1).favorites, {})
  progress().setNote('a', 'only A')
  await auth().logout()
  assert.equal(progress().favorites.guest.note, 'offline')
  await auth().register('b', '', '')
  assert.deepEqual(requests.at(-1).favorites, {})
  await auth().logout()
  await auth().login('a', '')
  assert.equal(progress().favorites.a.note, 'only A')
  assert.equal(JSON.parse(rows.get('a').favorites).a.note, 'only A')
})

test('old tab cannot sync after the session cookie changes', async () => {
  const before = rows.get('a')
  assert.equal((await send({ ...requests.at(-1), ownerId: 'b' })).status, 409)
  assert.equal((await send({ ...requests.at(-1), ownerId: undefined })).status, 400)
  assert.equal(rows.get('a'), before)
})

test('clear during login sync runs last and survives the stale response', async () => {
  const gate = Promise.withResolvers()
  pause = () => gate.promise
  const loading = auth().init()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(auth().syncStatus, 'syncing')
  progress().resetAll()
  forcePush()
  gate.resolve()
  await loading
  assert.equal(requests.at(-1).force, true)
  assert.deepEqual(JSON.parse(rows.get('a').favorites), {})
  assert.equal(progress().pendingReset, false)
})

test('failed clear is retried on the next login for the same account only', async () => {
  pause = async () => { throw new Error('offline') }
  forcePush()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(progress().pendingReset, true)
  await auth().logout()
  await auth().login('b', '')
  assert.equal(requests.at(-1).force, false)
  await auth().logout()
  await auth().login('a', '')
  assert.equal(requests.at(-1).force, true)
  assert.equal(progress().pendingReset, false)
})

test('an earlier session cannot change sync status after logout', async () => {
  const gate = Promise.withResolvers()
  pause = () => gate.promise
  const previous = auth().init()
  await new Promise((resolve) => setImmediate(resolve))
  await auth().logout()
  gate.resolve()
  await previous
  assert.equal(auth().syncStatus, 'idle')
  assert.equal(progress().favorites.guest.note, 'offline')
})
