import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchPages } from './statisticsData.js'

test('페이지 조회는 일관된 offset으로 모든 페이지를 합친다', async () => {
  const calls = []
  const result = await fetchPages(() => ({
    range(from, to) {
      calls.push([from, to])
      const page = from === 0 ? [{ id: 'a' }, { id: 'b' }] : [{ id: 'c' }]
      return Promise.resolve({ data: page, error: null })
    },
  }), 2)
  assert.deepEqual(calls, [[0, 1], [2, 3]])
  assert.deepEqual(result.map((row) => row.id), ['a', 'b', 'c'])
})

test('페이지 조회 오류는 부분 결과를 정상 데이터로 반환하지 않는다', async () => {
  await assert.rejects(
    () => fetchPages(() => ({ range: () => Promise.resolve({ data: [{ id: 'partial' }], error: new Error('network') }) }), 2),
    /network/,
  )
})
