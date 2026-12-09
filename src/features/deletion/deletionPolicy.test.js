import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DELETE_ROOM_CONFIRMATION,
  DELETE_EXERCISE_CONFIRMATION,
  mapDeletionError,
} from './deletionPolicy.js'

test('삭제 확인 문구는 새 영구 삭제 정책을 안내한다', () => {
  assert.equal(DELETE_ROOM_CONFIRMATION, '운동방을 삭제하면 해당 방의 모든 운동 기록과 채팅 기록이 함께 삭제되며, 통계에서도 제외됩니다. 삭제한 데이터는 복구할 수 없어요.')
  assert.equal(DELETE_EXERCISE_CONFIRMATION, '이 운동 종목을 삭제하면 해당 날짜의 모든 참여자 운동 기록이 삭제되며, 통계에서도 제외됩니다.')
})

test('삭제 RPC 오류를 사용자 메시지로 변환한다', () => {
  assert.equal(mapDeletionError({ message: 'room_delete_not_allowed' }), '운동방장만 운동방을 삭제할 수 있어요.')
  assert.equal(mapDeletionError({ message: 'room_not_found' }), '운동방을 찾지 못했어요.')
  assert.equal(mapDeletionError({ message: 'workout_entry_not_found' }), '운동 종목을 찾지 못했어요.')
  assert.equal(mapDeletionError({ message: 'workout_set_not_found' }), '운동 세트를 찾지 못했어요.')
  assert.equal(mapDeletionError({ message: 'unexpected database detail' }), '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.')
})
