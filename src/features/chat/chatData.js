export const CHAT_MESSAGE_MAX_LENGTH = 2000
export const CHAT_PAGE_SIZE = 30

export function normalizeMessageInput(value) {
  const content = typeof value === 'string' ? value.trim() : ''
  return content && content.length <= CHAT_MESSAGE_MAX_LENGTH ? content : null
}

export function normalizeMessage(value) {
  if (!value || typeof value.id !== 'string' || typeof value.content !== 'string') return null
  if (value.senderType === 'ai' || value.sender_type === 'ai') return null
  return {
    id: value.id,
    roomId: value.roomId ?? value.room_id,
    senderType: value.senderType ?? value.sender_type ?? 'user',
    senderUserId: value.senderUserId ?? value.sender_user_id ?? null,
    senderAgentId: value.senderAgentId ?? value.sender_agent_id ?? null,
    content: value.content,
    createdAt: value.createdAt ?? value.created_at,
  }
}

export function normalizeMessages(values) {
  return dedupeMessages(values.map(normalizeMessage).filter(Boolean)).sort((first, second) => String(first.createdAt).localeCompare(String(second.createdAt)))
}

export function dedupeMessages(values) {
  const map = new Map()
  values.forEach((value) => {
    if (value?.id && !map.has(value.id)) map.set(value.id, value)
  })
  return [...map.values()]
}
