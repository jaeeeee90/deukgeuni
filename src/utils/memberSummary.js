export function formatMemberSummary(members) {
  const sortedMembers = [...members].sort((first, second) => {
    const firstIsVirtual = typeof first !== 'string' && first.id === 'ai-deukgeuni'
    const secondIsVirtual = typeof second !== 'string' && second.id === 'ai-deukgeuni'
    if (firstIsVirtual !== secondIsVirtual) return firstIsVirtual ? 1 : -1
    const firstName = typeof first === 'string' ? first : first.name
    const secondName = typeof second === 'string' ? second : second.name
    return firstName.localeCompare(secondName, 'ko')
  })
  const virtualFriend = sortedMembers.find((member) => typeof member !== 'string' && member.id === 'ai-deukgeuni')
  const visibleMembers = virtualFriend
    ? [...sortedMembers.filter((member) => member !== virtualFriend).slice(0, 2), virtualFriend]
    : sortedMembers.slice(0, 3)
  const visibleNames = visibleMembers.map((member) =>
    typeof member === 'string' ? member : member.name,
  )
  const names = visibleNames.join(', ')
  const overflowSuffix = sortedMembers.length > 3 ? ' 등' : ''
  const displayedNames = names ? `${names}${overflowSuffix} ` : ''

  return `${displayedNames}(${members.length}명)`
}
