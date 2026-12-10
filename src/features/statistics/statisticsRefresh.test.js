import test from 'node:test'
import assert from 'node:assert/strict'
import { createStatisticsRefresh, restoreStatisticsBaseDate, statisticsLoadFailure } from './statisticsRefresh.js'
import { getPeriodRange } from './statisticsDates.js'

const deferred = () => {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

test('session JSON dates restore to the same local calendar period', () => {
  const date = new Date(2026, 5, 15, 9)
  const stored = JSON.parse(JSON.stringify(date))
  assert.deepEqual(getPeriodRange('1m', restoreStatisticsBaseDate(stored)), getPeriodRange('1m', date))
  assert.deepEqual(getPeriodRange('7d', restoreStatisticsBaseDate('2026-06-15')), { startDate: '2026-06-09', endDate: '2026-06-15' })
})

test('failed same-key refresh retains loaded identity and all previous data', () => {
  const state = { loadedKey: 'me:personal', data: { rooms: ['room'] }, allTimeData: { sets: ['set'] }, loading: true, error: null }
  assert.deepEqual(statisticsLoadFailure(state, 'offline'), { ...state, loading: false, error: 'offline' })
})

test('force refresh clears all period caches, coalesces and fetches a trailing fresh result', async () => {
  const cache = new Map([['other-period', { data: 'stale' }]])
  const first = deferred()
  let calls = 0
  const published = []
  const resource = createStatisticsRefresh({ cache, key: 'current', fetch: async () => ++calls === 1 ? first.promise : { data: 'fresh' }, onStart() {}, onSuccess: (value) => published.push(value), onError() {} })
  const loading = resource.load()
  resource.load()
  const force = resource.load({ force: true })
  assert.equal(cache.size, 0)
  assert.equal(calls, 1)
  first.resolve({ data: 'old' })
  await Promise.all([loading, force])
  assert.equal(calls, 2)
  assert.deepEqual(cache.get('current'), { data: 'fresh' })
  assert.deepEqual(published.at(-1), { data: 'fresh' })
  await resource.load()
  assert.equal(calls, 2)
})

test('disposed statistics scopes cannot cache or publish stale results including failures', async () => {
  const pending = deferred()
  const cache = new Map()
  const effects = []
  const resource = createStatisticsRefresh({ cache, key: 'old-user', fetch: () => pending.promise, onStart() {}, onSuccess: () => effects.push('success'), onError: () => effects.push('error') })
  const loading = resource.load()
  resource.dispose()
  pending.resolve({ data: 'old-user-data' })
  assert.equal((await loading).stale, true)
  assert.equal(cache.size, 0)
  assert.deepEqual(effects, [])
})

test('refresh errors retain cache snapshots and allow later retry', async () => {
  const cache = new Map([['current', { data: 'previous' }]])
  let calls = 0
  const failures = []
  const resource = createStatisticsRefresh({ cache, key: 'current', fetch: async () => { if (++calls === 1) throw new Error('offline'); return { data: 'new' } }, onStart() {}, onSuccess() {}, onError: (error) => failures.push(error.message) })
  const result = await resource.load({ force: true })
  assert.equal(typeof result.error, 'string')
  assert.equal(result.cause.message, 'offline')
  assert.deepEqual(failures, ['offline'])
  assert.deepEqual(await resource.load({ force: true }), { data: 'new', error: null })
})
