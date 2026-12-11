import assert from 'node:assert/strict'
import test from 'node:test'
import { dedupeMessages, normalizeMessageInput, normalizeMessages } from './chatData.js'

test('빈 메시지와 길이 초과 메시지를 거부한다', () => {
  assert.equal(normalizeMessageInput('   '), null)
  assert.equal(normalizeMessageInput('a'.repeat(2001)), null)
  assert.equal(normalizeMessageInput('  안녕하세요  '), '안녕하세요')
})

test('메시지를 일반 데이터로 정규화한다', () => {
  assert.deepEqual(normalizeMessages([{ id: 'm1', room_id: 'r1', sender_type: 'user', sender_user_id: 'u1', content: '안녕', created_at: '2026-12-07T10:00:00Z' }]), [{
    id: 'm1', roomId: 'r1', senderType: 'user', senderUserId: 'u1', senderAgentId: null, content: '안녕', createdAt: '2026-12-07T10:00:00Z',
  }])
})

test('Realtime 중복 메시지를 ID 기준으로 한 번만 유지한다', () => {
  const result = dedupeMessages([
    { id: 'm1', createdAt: '2026-12-07T10:00:00Z' },
    { id: 'm1', createdAt: '2026-12-07T10:00:00Z' },
    { id: 'm2', createdAt: '2026-12-07T10:01:00Z' },
  ])
  assert.deepEqual(result.map((message) => message.id), ['m1', 'm2'])
})

test('저장된 AI 친구 답변을 채팅에 표시한다', () => {
  assert.deepEqual(normalizeMessages([{ id: 'ai-1', room_id: 'r1', sender_type: 'ai', sender_agent_id: 'ai-deukgeuni', content: '같이 운동하자!', created_at: '2026-12-07T10:00:00Z' }]), [{
    id: 'ai-1', roomId: 'r1', senderType: 'ai', senderUserId: null, senderAgentId: 'ai-deukgeuni', content: '같이 운동하자!', createdAt: '2026-12-07T10:00:00Z',
  }])
})
