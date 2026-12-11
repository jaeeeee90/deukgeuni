import assert from 'node:assert/strict'
import test from 'node:test'
import { createEventPayload, createReportPayload, reportResult, aiErrorMessage } from './aiRequests.js'

test('event request uses only persisted source IDs and a valid event kind', () => {
  const roomId = '00000000-0000-0000-0000-000000000002'
  const eventId = '00000000-0000-0000-0000-000000000003'
  assert.deepEqual(createEventPayload('set', roomId, eventId), { action: 'set', roomId, eventId })
  assert.equal(createEventPayload('set', roomId, null), null)
  assert.equal(createEventPayload('delete', roomId, eventId), null)
})

test('report request uses selected period and room without client statistics', () => {
  assert.deepEqual(createReportPayload('personal', null, { startDate: null, endDate: '2026-12-12' }), {
    action: 'report', scope: 'personal', roomId: null, startDate: null, endDate: '2026-12-12',
  })
  assert.equal(createReportPayload('group', null, { startDate: null, endDate: '2026-12-12' }), null)
})

test('report output accepts only both Korean section strings', () => {
  assert.deepEqual(reportResult({ goodPoints: '운동을 이어 갔습니다.', weakPoints: '기록이 적습니다.' }), {
    goodPoints: '운동을 이어 갔습니다.', weakPoints: '기록이 적습니다.',
  })
  assert.equal(reportResult({ goodPoints: '좋아요' }), null)
})

test('known server errors map to safe actionable copy', () => {
  assert.match(aiErrorMessage({ code: 'ai_disabled' }), /중단/)
  assert.match(aiErrorMessage({ code: 'quota_exceeded' }), /한도/)
  assert.match(aiErrorMessage({ code: 'unauthorized' }), /로그인/)
  assert.doesNotMatch(aiErrorMessage({ message: 'private upstream details' }), /private/)
})
