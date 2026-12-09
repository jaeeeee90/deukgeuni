export const AI_FRIEND_MEMBER = Object.freeze({ id: 'ai-deukgeuni', name: '김가상', readOnly: true })

export function getWorkoutDisplayMembers(members, virtualFriendJoined) {
  const humans = members.filter((member) => member.id !== AI_FRIEND_MEMBER.id).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  return virtualFriendJoined ? [...humans, AI_FRIEND_MEMBER] : humans
}

function compareSetCreation(first, second) {
  const firstTime = first.createdAt ?? ''
  const secondTime = second.createdAt ?? ''
  if (firstTime !== secondTime) {
    if (!firstTime) return 1
    if (!secondTime) return -1
    const byTime = String(firstTime).localeCompare(String(secondTime))
    if (byTime !== 0) return byTime
  }
  const byOrder = Number(first.recordedOrder ?? Number.MAX_SAFE_INTEGER) - Number(second.recordedOrder ?? Number.MAX_SAFE_INTEGER)
  return byOrder || String(first.id).localeCompare(String(second.id))
}

export function getDerivedAiSetsByEntry(state, roomId, date) {
  const grouped = new Map()
  const entries = state.exercises.filter((entry) => entry.roomId === roomId && entry.date === date)
  entries.forEach((entry) => {
    const sourceSets = state.sets
      .filter((set) => set.entryId === entry.id)
      .sort(compareSetCreation)
    const firstSet = sourceSets[0]
    if (!firstSet) return
    const baseUserId = firstSet.userId
    const copiedSets = sourceSets
      .filter((set) => set.userId === baseUserId)
      .sort((first, second) => (first.order - second.order) || compareSetCreation(first, second))
      .map((set, index) => ({ ...set, id: `virtual-${set.id}`, userId: AI_FRIEND_MEMBER.id, order: index + 1 }))
    grouped.set(entry.id, copiedSets)
  })
  return grouped
}
