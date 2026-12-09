import assert from 'node:assert/strict'
import test from 'node:test'
import * as display from './aiFriendDisplay.js'

test('표시 이름과 읽기 전용 속성만 추가하고 가상 친구 식별자를 유지한다', () => {
  assert.deepEqual(display.AI_FRIEND_MEMBER, { id: 'ai-deukgeuni', name: '김제미', readOnly: true })
})

test('김제미가 참여하면 기존 회원 목록 순서와 스타일을 공유하도록 정렬한다', () => {
  const humans = [{ id: 'a', name: '한민수' }, { id: 'b', name: '강민수' }]
  assert.deepEqual(display.getWorkoutDisplayMembers(humans, true).map(({ name }) => name), ['강민수', '김제미', '한민수'])
  assert.deepEqual(display.getWorkoutDisplayMembers(humans, false).map(({ name }) => name), ['강민수', '한민수'])
  assert.equal(humans.length, 2)
})

test('실제 세트의 최초 기록자를 기준으로 김제미 기록을 파생한다', () => {
  const state = {
    exercises: [{ id: 'entry-1', roomId: 'room-1', date: '2026-12-09', exerciseId: 'bench' }],
    sets: [
      { id: 'set-b-1', entryId: 'entry-1', userId: 'member-b', order: 1, recordedOrder: 2, recordingMethod: 'weight-reps', weight: 40, reps: 8 },
      { id: 'set-a-1', entryId: 'entry-1', userId: 'member-a', order: 1, recordedOrder: 1, recordingMethod: 'weight-reps', weight: 60, reps: 10 },
      { id: 'set-a-2', entryId: 'entry-1', userId: 'member-a', order: 2, recordedOrder: 3, recordingMethod: 'weight-reps', weight: 65, reps: 8 },
    ],
  }
  const groups = display.getDerivedAiSetsByEntry(state, 'room-1', '2026-12-09')
  assert.deepEqual(groups.get('entry-1').map(({ userId, weight, reps }) => [userId, weight, reps]), [
    ['ai-deukgeuni', 60, 10],
    ['ai-deukgeuni', 65, 8],
  ])
})

test('동일 기록 순서에서는 세트 ID로 기준을 결정한다', () => {
  const state = {
    exercises: [{ id: 'entry-1', roomId: 'room-1', date: '2026-12-09', exerciseId: 'run' }],
    sets: [
      { id: 'z-set', entryId: 'entry-1', userId: 'member-z', order: 1, recordedOrder: 1, recordingMethod: 'reps', reps: 5 },
      { id: 'a-set', entryId: 'entry-1', userId: 'member-a', order: 1, recordedOrder: 1, recordingMethod: 'reps', reps: 9 },
    ],
  }
  const groups = display.getDerivedAiSetsByEntry(state, 'room-1', '2026-12-09')
  assert.equal(groups.get('entry-1')[0].reps, 9)
})
