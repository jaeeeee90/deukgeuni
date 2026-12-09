export function getDisplayName(profile, user) {
  const profileName = typeof profile?.display_name === 'string' ? profile.display_name.trim() : ''
  if (profileName) return profileName
  const metadataName = typeof user?.user_metadata?.display_name === 'string' ? user.user_metadata.display_name.trim() : ''
  return metadataName || '운동 친구'
}

export function getPasswordConfirmationMessage(password, passwordConfirmation) {
  if (!passwordConfirmation) return ''
  return password === passwordConfirmation
    ? '비밀번호가 일치합니다.'
    : '비밀번호가 일치하지 않습니다. 다시 입력해 주세요.'
}

export function normalizeGuestNickname(value) {
  const nickname = typeof value === 'string' ? value.trim() : ''
  return nickname && nickname.length <= 30 ? nickname : null
}

export function isAnonymousUser(user) {
  return user?.is_anonymous === true
}
