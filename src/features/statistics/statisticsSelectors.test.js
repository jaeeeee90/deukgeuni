import assert from 'node:assert/strict'
import test from 'node:test'
import { getPeriodRange } from './statisticsDates.js'
import {
  calculateStreaks,
  getBodyPartDistribution,
  getExercisePR,
  getGroupStatistics,
  getPersonalStatistics,
  getWorkoutParticipationDates,
  normalizeStatisticsRecords,
} from './statisticsSelectors.js'

const baseEntries = [
  { id: 'entry-a', room_id: 'room-a', workout_date: '2024-02-29', exercise_id: 'bench-press', exercise_name: '벤치프레스', exercise_categories: ['가슴', '팔'], recording_method: 'weight-reps' },
  { id: 'entry-b', room_id: 'room-a', workout_date: '2024-03-01', exercise_id: 'push-up', exercise_name: '푸시업', exercise_categories: ['가슴', '팔'], recording_method: 'reps' },
  { id: 'entry-c', room_id: 'room-b', workout_date: '2024-03-01', exercise_id: 'plank', exercise_name: '플랭크', exercise_categories: ['복근·코어'], recording_method: 'duration' },
]

const baseSets = [
  { id: 'set-a', entry_id: 'entry-a', user_id: 'user-a', set_order: 1, recorded_order: 1, recording_method: 'weight-reps', weight: 60, reps: 10 },
  { id: 'set-a', entry_id: 'entry-a', user_id: 'user-a', set_order: 1, recorded_order: 1, recording_method: 'weight-reps', weight: 60, reps: 10 },
  { id: 'set-b', entry_id: 'entry-b', user_id: 'user-a', set_order: 1, recorded_order: 2, recording_method: 'reps', reps: 20 },
  { id: 'set-c', entry_id: 'entry-c', user_id: 'user-a', set_order: 1, recorded_order: 3, recording_method: 'duration', duration_seconds: 90 },
  { id: 'set-d', entry_id: 'entry-a', user_id: 'user-b', set_order: 1, recorded_order: 4, recording_method: 'weight-reps', weight: 50, reps: 8 },
]

function records() {
  return normalizeStatisticsRecords({
    entries: baseEntries,
    sets: baseSets,
    rooms: [
      { id: 'room-a', name: 'A방' },
      { id: 'room-b', name: 'B방' },
    ],
    members: [
      { room_id: 'room-a', user_id: 'user-a', display_name: '나', status: 'active' },
      { room_id: 'room-a', user_id: 'user-b', display_name: '친구', status: 'active' },
    ],
  })
}

test('기간 필터는 기준일 포함 7일과 달력 월 계산을 제공한다', () => {
  assert.deepEqual(getPeriodRange('7d', '2024-03-01'), { startDate: '2024-02-24', endDate: '2024-03-01' })
  assert.deepEqual(getPeriodRange('1m', '2024-03-31'), { startDate: '2024-02-29', endDate: '2024-03-31' })
  assert.deepEqual(getPeriodRange('1y', '2024-02-29'), { startDate: '2023-02-28', endDate: '2024-02-29' })
})

test('운동 참여일은 참여 상태가 아니라 실제 세트가 있는 날짜만 반환한다', () => {
  const data = normalizeStatisticsRecords({
    entries: [
      { id: 'empty-entry', room_id: 'room-a', workout_date: '2024-03-02', exercise_id: 'squat', exercise_name: '스쿼트', recording_method: 'reps' },
      { id: 'recorded-entry', room_id: 'room-a', workout_date: '2024-03-03', exercise_id: 'squat', exercise_name: '스쿼트', recording_method: 'reps' },
    ],
    sets: [{ id: 'recorded-set', entry_id: 'recorded-entry', user_id: 'user-a', set_order: 1, recording_method: 'reps', reps: 10 }],
  })
  assert.deepEqual(getWorkoutParticipationDates(data, { userId: 'user-a' }), ['2024-03-03'])
})

test('동일 세트 ID는 한 번만 집계하고 서로 다른 세트는 유지한다', () => {
  const result = getPersonalStatistics(records(), { userId: 'user-a', startDate: '2024-01-01', endDate: '2024-12-31' })
  assert.equal(result.summary.setCount, 3)
})

test('여러 방의 같은 날짜는 개인 운동 일수에서 한 번만 센다', () => {
  const result = getPersonalStatistics(records(), { userId: 'user-a', startDate: '2024-01-01', endDate: '2024-12-31' })
  assert.equal(result.summary.workoutDays, 2)
  assert.equal(result.roomStats.find((room) => room.roomId === 'room-a').workoutDays, 2)
})

test('기록 방식별 지표를 서로 합치지 않는다', () => {
  const result = getPersonalStatistics(records(), { userId: 'user-a', startDate: '2024-01-01', endDate: '2024-12-31' })
  assert.equal(result.summary.metrics['weight-reps'].volume, 600)
  assert.equal(result.summary.metrics.reps.totalReps, 20)
  assert.equal(result.summary.metrics.duration.totalDurationSeconds, 90)
})

test('다중 자극 부위 세트는 중복 제거 후 균등 배분한다', () => {
  const distribution = getBodyPartDistribution(records(), { userId: 'user-a', startDate: '2024-01-01', endDate: '2024-12-31' })
  assert.equal(distribution.total, 3)
  assert.equal(distribution.byCategory['가슴'], 1)
  assert.equal(distribution.byCategory['팔'], 1)
  assert.equal(distribution.byCategory['복근·코어'], 1)
})

test('분류 정보가 없는 운동은 미분류로 집계한다', () => {
  const data = normalizeStatisticsRecords({
    entries: [{ id: 'x', room_id: 'r', workout_date: '2024-01-01', exercise_id: 'x', exercise_name: '미분류', exercise_categories: [], recording_method: 'reps' }],
    sets: [{ id: 's', entry_id: 'x', user_id: 'u', set_order: 1, recording_method: 'reps', reps: 1 }],
  })
  const distribution = getBodyPartDistribution(data, { userId: 'u', startDate: '2024-01-01', endDate: '2024-01-01' })
  assert.equal(distribution.byCategory['미분류'], 1)
})

test('PR 동률이면 최초 달성 날짜를 반환한다', () => {
  const result = getExercisePR(records(), { userId: 'user-a', exerciseId: 'bench-press' })
  assert.deepEqual(result, { value: 60, achievedDate: '2024-02-29', recordingMethod: 'weight-reps', metric: 'weight' })
})

test('현재 연속 운동과 최장 연속 운동을 계산한다', () => {
  assert.deepEqual(calculateStreaks(['2024-02-28', '2024-02-29', '2024-03-01'], '2024-03-01'), { current: 3, longest: 3 })
  assert.deepEqual(calculateStreaks([], '2024-03-01'), { current: 0, longest: 0 })
})

test('그룹 통계는 기록이 없는 active 회원도 0으로 포함한다', () => {
  const data = normalizeStatisticsRecords({
    ...records(),
    members: [
      { room_id: 'room-a', user_id: 'user-a', display_name: '나', status: 'active' },
      { room_id: 'room-a', user_id: 'user-b', display_name: '친구', status: 'active' },
      { room_id: 'room-a', user_id: 'user-c', display_name: '기록 없음', status: 'active' },
    ],
  })
  const result = getGroupStatistics(data, { roomId: 'room-a', startDate: '2024-01-01', endDate: '2024-12-31' })
  assert.equal(result.summary.groupWorkoutDays, 2)
  assert.equal(result.summary.togetherDays, 1)
  assert.equal(result.members.find((member) => member.userId === 'user-c').setCount, 0)
})

test('기간 밖의 세트는 통계에 포함하지 않는다', () => {
  const result = getPersonalStatistics(records(), { userId: 'user-a', startDate: '2024-03-01', endDate: '2024-03-01' })
  assert.equal(result.summary.setCount, 2)
  assert.equal(result.summary.workoutDays, 1)
})

test('그룹 날짜 상세에는 회원별 운동 종목과 세트 수를 포함한다', () => {
  const result = getGroupStatistics(records(), { roomId: 'room-a', startDate: '2024-01-01', endDate: '2024-12-31' })
  const detail = result.dailyDetails.find((item) => item.date === '2024-02-29')
  assert.equal(detail.members.length, 2)
  assert.equal(detail.members.find((member) => member.userId === 'user-a').setCount, 1)
  assert.equal(detail.members.find((member) => member.userId === 'user-b').setCount, 1)
})

test('그룹 종목 비교에는 기록이 없는 active 회원도 포함한다', () => {
  const data = normalizeStatisticsRecords({
    ...records(),
    members: [
      { room_id: 'room-a', user_id: 'user-a', display_name: '나', status: 'active' },
      { room_id: 'room-a', user_id: 'user-b', display_name: '친구', status: 'active' },
      { room_id: 'room-a', user_id: 'user-c', display_name: '기록 없음', status: 'active' },
    ],
  })
  const result = getGroupStatistics(data, { roomId: 'room-a', startDate: '2024-01-01', endDate: '2024-12-31' })
  const exercise = result.exerciseProgress.find((item) => item.exerciseId === 'bench-press')
  assert.equal(exercise.members.length, 3)
  assert.equal(exercise.members.find((member) => member.userId === 'user-c').pr, null)
})

test('시간·거리 PR은 최장 거리와 최장 시간을 함께 반환한다', () => {
  const data = normalizeStatisticsRecords({
    entries: [
      { id: 'run-a', room_id: 'room-a', workout_date: '2024-01-01', exercise_id: 'running', exercise_name: '러닝', exercise_categories: ['유산소'], recording_method: 'duration-distance' },
      { id: 'run-b', room_id: 'room-a', workout_date: '2024-01-03', exercise_id: 'running', exercise_name: '러닝', exercise_categories: ['유산소'], recording_method: 'duration-distance' },
    ],
    sets: [
      { id: 'run-set-a', entry_id: 'run-a', user_id: 'user-a', set_order: 1, recording_method: 'duration-distance', duration_minutes: 30, distance_km: 5 },
      { id: 'run-set-b', entry_id: 'run-b', user_id: 'user-a', set_order: 1, recording_method: 'duration-distance', duration_minutes: 45, distance_km: 4 },
    ],
  })
  const result = getExercisePR(data, { userId: 'user-a', exerciseId: 'running' })
  assert.equal(result.value, 5)
  assert.equal(result.achievedDate, '2024-01-01')
  assert.equal(result.maxDurationMinutes, 45)
})
