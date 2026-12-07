import assert from 'node:assert/strict'
import test from 'node:test'
import { getTrendMetricOptions, getTrendStep, getWeeklyAverageDays, selectTrendValue } from './statisticsViewData.js'

test('선택 기간의 주간 평균 운동 일수를 계산한다', () => {
  assert.equal(getWeeklyAverageDays(3, '2024-01-01', '2024-01-14'), 1.5)
  assert.equal(getWeeklyAverageDays(0, '2024-01-01', '2024-01-01'), 0)
})

test('기간별 추이 집계 단위를 선택한다', () => {
  assert.equal(getTrendStep('7d'), 'day')
  assert.equal(getTrendStep('1m'), 'day')
  assert.equal(getTrendStep('3m'), 'week')
  assert.equal(getTrendStep('1y'), 'month')
})

test('기록 방식별 유효한 추이 지표만 제공한다', () => {
  assert.deepEqual(getTrendMetricOptions('weight-reps').map((item) => item.id), ['maxWeight', 'maxReps', 'totalReps', 'volume', 'setCount'])
  assert.deepEqual(getTrendMetricOptions('duration-distance').map((item) => item.id), ['totalDistanceKm', 'totalDurationMinutes', 'averageSpeedKmh', 'recordCount'])
})

test('추이 값이 없는 기록은 임의의 0이 아니라 null로 표시한다', () => {
  assert.equal(selectTrendValue({ metrics: { 'weight-reps': { maxWeight: 50 } } }, 'maxWeight'), 50)
  assert.equal(selectTrendValue({ metrics: { reps: {} } }, 'totalReps'), null)
})
