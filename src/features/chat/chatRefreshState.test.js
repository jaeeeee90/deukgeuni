import assert from 'node:assert/strict'
import test from 'node:test'
import { mergeChatMessages, shouldScrollToBottom, createChatRequestQueue, applyChatPage, captureChatScroll, restoreChatScroll } from './chatRefreshState.js'

test('anchor restoration offsets prepended height without jumping to bottom', () => {
  let top = 40
  const element = { dataset: { messageId: 'visible' }, getBoundingClientRect: () => ({ top, bottom: top + 80 }) }
  const list = { scrollTop: 200, scrollHeight: 1000, clientHeight: 300, getBoundingClientRect: () => ({ top: 20 }), querySelectorAll: () => [element] }
  const snapshot = captureChatScroll(list)
  top += 120
  restoreChatScroll(list, snapshot)
  assert.equal(list.scrollTop, 320)
  assert.equal(snapshot.nearBottom, false)
})

const message = (id, createdAt = '2026-01-01T00:00:00Z') => ({ id, createdAt })

test('refresh preserves exhausted history pagination while older pages update it', () => {
  const exhausted = { messages: [message('old')], hasMore: false, initialized: true }
  assert.equal(applyChatPage(exhausted, [message('latest')], { pageSize: 1 }).hasMore, false)
  assert.equal(applyChatPage({ ...exhausted, hasMore: true }, [], {}).hasMore, true)
  assert.equal(applyChatPage(exhausted, [message('older')], { older: true, pageSize: 1 }).hasMore, true)
  assert.equal(applyChatPage(exhausted, [], { older: true }).hasMore, false)
  assert.equal(applyChatPage({ messages: [message('live')], initialized: false }, [message('a')], { pageSize: 1 }).hasMore, true)
})

test('latest page retains older history and realtime messages, deduplicated with stable timestamp/id ordering', () => {
  assert.deepEqual(mergeChatMessages([message('old', '2025-01-01'), message('b'), message('live', '2027-01-01')], [message('b'), message('a')]).map((item) => item.id), ['old', 'a', 'b', 'live'])
})

test('scroll follows initial messages, own sends and realtime only near bottom, never refresh/history', () => {
  assert.equal(shouldScrollToBottom({ kind: 'send', changed: false }), false)
  assert.equal(shouldScrollToBottom({ kind: 'realtime', nearBottom: true, changed: false }), false)
  assert.equal(shouldScrollToBottom({ initial: true }), true)
  assert.equal(shouldScrollToBottom({ kind: 'send', nearBottom: false }), true)
  assert.equal(shouldScrollToBottom({ kind: 'realtime', nearBottom: true }), true)
  for (const kind of ['older', 'latest', 'realtime']) assert.equal(shouldScrollToBottom({ kind, nearBottom: false }), false)
  for (const kind of ['older', 'latest']) assert.equal(shouldScrollToBottom({ kind, nearBottom: true }), false)
})

test('requests coalesce and serialize older/latest, with a queued reconnect reload', async () => {
  const calls = []
  const releases = []
  const queue = createChatRequestQueue((kind) => new Promise((resolve) => { calls.push(kind); releases.push(resolve) }))
  const older = queue('older')
  const sameOlder = queue('older')
  const latest = queue('latest')
  const sameLatest = queue('latest')
  assert.equal(older, sameOlder)
  assert.equal(latest, sameLatest)
  assert.deepEqual(calls, ['older'])
  releases.shift()({ error: null })
  await older
  assert.deepEqual(calls, ['older', 'latest'])
  const reconnect = queue('latest', { queueLatest: true })
  assert.notEqual(reconnect, latest)
  releases.shift()({ error: null })
  await latest
  assert.deepEqual(calls, ['older', 'latest', 'latest'])
  releases.shift()({ error: null })
  await reconnect
})
