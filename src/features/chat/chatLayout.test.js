import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const cssPath = fileURLToPath(new URL('./chat.css', import.meta.url))
const css = readFileSync(cssPath, 'utf8')
const chatInputRule = css.match(/\.chat-input\s*\{([^}]*)\}/)?.[1] ?? ''

test('채팅 입력창은 앱 내부 flex 레이아웃에 속하고 viewport fixed를 사용하지 않는다', () => {
  assert.doesNotMatch(chatInputRule, /position:\s*fixed/)
  assert.match(css, /\.room-chat-page\s*\{[^}]*display:\s*flex/s)
  assert.match(css, /\.chat-message-list\s*\{[^}]*overflow-y:\s*auto/s)
})

test('채팅 입력창은 모바일 Safari 자동 확대를 막을 수 있는 16px 입력 크기를 사용한다', () => {
  assert.match(css, /\.chat-input input\s*\{[^}]*font-size:\s*16px/s)
})
