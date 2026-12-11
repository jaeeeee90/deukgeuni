const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const date = /^\d{4}-\d{2}-\d{2}$/

export function createEventPayload(action, roomId, eventId) {
  if (!['chat', 'set'].includes(action) || !uuid.test(roomId ?? '') || !uuid.test(eventId ?? '')) return null
  return { action, roomId, eventId }
}

export function createReportPayload(scope, roomId, range) {
  if (!['personal', 'group'].includes(scope) || (scope === 'group' && !uuid.test(roomId ?? '')) || (roomId && !uuid.test(roomId)) || !date.test(range?.endDate ?? '') || (range.startDate && !date.test(range.startDate))) return null
  return { action: 'report', scope, roomId: roomId ?? null, startDate: range.startDate ?? null, endDate: range.endDate }
}

export function reportResult(value) {
  const goodPoints = value?.goodPoints?.trim()
  const weakPoints = value?.weakPoints?.trim()
  return goodPoints && weakPoints ? { goodPoints, weakPoints } : null
}

export function aiErrorMessage(error) {
  const code = error?.code
  if (code === 'ai_disabled') return 'AI 호출이 중단되어 있어요.'
  if (code === 'quota_exceeded' || code === 'rate_limited') return 'AI 호출 한도에 도달했어요. 잠시 후 다시 시도해 주세요.'
  if (code === 'unauthorized' || code === 'auth_required') return '로그인 세션을 확인해 주세요.'
  if (code === 'report_pending') return '이미 리포트를 생성 중이에요. 잠시 후 다시 확인해 주세요.'
  if (code === 'room_event_not_allowed' || code === 'report_not_allowed') return '이 운동방에 접근할 수 없어요.'
  return 'AI 응답을 받지 못했어요. 잠시 후 다시 시도해 주세요.'
}
