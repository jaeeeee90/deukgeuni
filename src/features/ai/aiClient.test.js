import assert from 'node:assert/strict'
import test from 'node:test'
import { mapAiError, normalizeAiResult } from './aiClientCore.js'

test('AI 연결 성공 응답을 정규화한다', () => {
  assert.deepEqual(normalizeAiResult({ success: true, model: 'gemini-3.1-flash-lite', response: '연결되었습니다.' }), {
    success: true,
    model: 'gemini-3.1-flash-lite',
    response: '연결되었습니다.',
  })
})

test('AI 오류 코드를 사용자 메시지로 매핑한다', () => {
  assert.equal(mapAiError({ code: 'quota_exceeded' }), '무료 API 호출 한도에 도달했어요. 잠시 후 다시 시도해 주세요.')
  assert.equal(mapAiError({ code: 'unauthorized' }), '로그인 세션을 확인한 뒤 다시 시도해 주세요.')
  assert.equal(mapAiError({ code: 'model_unavailable' }), '현재 AI 모델을 사용할 수 없어요.')
})
