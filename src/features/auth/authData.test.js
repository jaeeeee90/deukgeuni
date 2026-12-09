import assert from 'node:assert/strict'
import test from 'node:test'
import { getDisplayName, getPasswordConfirmationMessage, isAnonymousUser, normalizeGuestNickname } from './authData.js'

test('uses the profile display name before auth metadata', () => {
  assert.equal(getDisplayName(
    { display_name: '  프로필 이름  ' },
    { user_metadata: { display_name: 'Auth 이름' } },
  ), '프로필 이름')
})

test('falls back safely while the profile is not available', () => {
  assert.equal(getDisplayName(null, { user_metadata: { display_name: '가입 이름' } }), '가입 이름')
  assert.equal(getDisplayName(null, null), '운동 친구')
})

test('does not show password confirmation feedback while the confirmation is empty', () => {
  assert.equal(getPasswordConfirmationMessage('secret12', ''), '')
})

test('shows an error when passwords do not match', () => {
  assert.equal(
    getPasswordConfirmationMessage('secret12', 'secret13'),
    '비밀번호가 일치하지 않습니다. 다시 입력해 주세요.',
  )
})

test('shows success when passwords match', () => {
  assert.equal(getPasswordConfirmationMessage('secret12', 'secret12'), '비밀번호가 일치합니다.')
})

test('updates the feedback when the original password changes', () => {
  assert.equal(
    getPasswordConfirmationMessage('changed12', 'secret12'),
    '비밀번호가 일치하지 않습니다. 다시 입력해 주세요.',
  )
})

test('체험 닉네임은 공백을 정리하고 30자까지 허용한다', () => {
  assert.equal(normalizeGuestNickname('  러닝 친구  '), '러닝 친구')
  assert.equal(normalizeGuestNickname(''), null)
  assert.equal(normalizeGuestNickname('a'.repeat(31)), null)
})

test('익명 사용자 JWT를 일반 회원과 구분한다', () => {
  assert.equal(isAnonymousUser({ is_anonymous: true }), true)
  assert.equal(isAnonymousUser({ is_anonymous: false }), false)
  assert.equal(isAnonymousUser(null), false)
})
