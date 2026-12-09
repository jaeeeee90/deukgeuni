export const DELETE_ROOM_CONFIRMATION = '운동방을 삭제하면 해당 방의 모든 운동 기록과 채팅 기록이 함께 삭제되며, 통계에서도 제외됩니다. 삭제한 데이터는 복구할 수 없어요.'
export const DELETE_EXERCISE_CONFIRMATION = '이 운동 종목을 삭제하면 해당 날짜의 모든 참여자 운동 기록이 삭제되며, 통계에서도 제외됩니다.'

export function mapDeletionError(error) {
  const message = String(error?.message ?? error ?? '').toLowerCase()
  if (message.includes('room_delete_not_allowed')) return '운동방장만 운동방을 삭제할 수 있어요.'
  if (message.includes('room_not_found')) return '운동방을 찾지 못했어요.'
  if (message.includes('workout_entry_delete_not_allowed') || message.includes('workout_set_delete_not_allowed')) return '이 운동방의 기록을 삭제할 권한이 없어요.'
  if (message.includes('workout_entry_not_found')) return '운동 종목을 찾지 못했어요.'
  if (message.includes('workout_set_not_found')) return '운동 세트를 찾지 못했어요.'
  if (message.includes('not_authenticated') || error?.code === '42501') return '로그인 상태를 확인한 뒤 다시 시도해 주세요.'
  return '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.'
}
