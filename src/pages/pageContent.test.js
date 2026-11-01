import assert from 'node:assert/strict'
import test from 'node:test'
import { STATISTICS_NOTICE } from './pageContent.js'

test('통계 화면은 향후 공개 안내 문구를 사용한다', () => {
  assert.equal(STATISTICS_NOTICE, '통계 기능은 향후 공개 예정입니다.')
})
