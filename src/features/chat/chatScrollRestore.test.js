import test from 'node:test'
import assert from 'node:assert/strict'
import { shouldRestoreChatScroll } from './chatRefreshState.js'

test('chat restores saved scroll after F5 but defaults new chats to the latest messages', () => {
  assert.equal(shouldRestoreChatScroll({ initialized: false, savedScrollTop: 640 }), true)
  assert.equal(shouldRestoreChatScroll({ initialized: false, savedScrollTop: null }), false)
  assert.equal(shouldRestoreChatScroll({ initialized: true, savedScrollTop: 0 }), false)
})
