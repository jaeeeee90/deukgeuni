import { useCallback, useEffect, useMemo, useState } from 'react'
import { createRefreshQueue } from './refreshQueue.js'
import { supabase } from '../../lib/supabaseClient.js'
import { getFirstRpcRow } from '../invitations/invitationData.js'
import {
  mapFriendError,
  normalizeFriendCode,
  normalizeFriendList,
  normalizeFriendRequests,
} from './friendData.js'
import { normalizeReceivedRoomFriendInvitations } from './roomFriendInvitationData.js'

const emptyRequests = () => ({ incoming: [], outgoing: [] })
const initialState = (userId) => ({
  userId, code: null, error: null, friends: [], loading: Boolean(userId),
  roomInvitations: [], requests: emptyRequests(), saving: false,
  searchError: null, searchLoading: false, searchResult: null,
})

function createFriendScope(userId) {
  let mutationInFlight = false
  let searchVersion = 0
  return {
    userId,
    nextSearch: () => ++searchVersion,
    isSearchCurrent: (version) => version === searchVersion,
    beginMutation: () => {
      if (mutationInFlight) return false
      mutationInFlight = true
      return true
    },
    endMutation: () => { mutationInFlight = false },
  }
}

export function useFriendStore(user) {
  const userId = user?.id ?? null
  const scope = useMemo(() => createFriendScope(userId), [userId])
  const [state, setState] = useState(() => initialState(userId))

  const loader = useMemo(() => createRefreshQueue(async (isCurrent) => {
    if (!supabase || !userId) {
      setState({
        userId,
        code: null,
        error: null,
        friends: [],
        loading: false,
        roomInvitations: [],
        requests: emptyRequests(),
        saving: false,
        searchError: null,
        searchLoading: false,
        searchResult: null,
      })
      return { error: null }
    }

    setState((current) => ({ ...(current.userId === userId ? current : initialState(userId)), loading: true, error: null }))

    try {
      const [codeResult, friendsResult, requestsResult, roomInvitationsResult] = await Promise.all([
        supabase.rpc('get_my_friend_code'),
        supabase.rpc('list_friends'),
        supabase.rpc('list_friend_requests'),
        supabase.rpc('list_received_room_friend_invitations'),
      ])
      if (!isCurrent()) return { error: null, stale: true }

      const firstError = codeResult.error || friendsResult.error || requestsResult.error || roomInvitationsResult.error
      if (firstError) {
        const message = mapFriendError(firstError)
        setState((current) => ({ ...current, error: message, loading: false }))
        return { error: message }
      }

      setState((current) => ({
        ...current,
        userId,
        code: typeof codeResult.data === 'string' ? codeResult.data : getFirstRpcRow(codeResult.data),
        error: null,
        friends: normalizeFriendList(friendsResult.data),
        loading: false,
        roomInvitations: normalizeReceivedRoomFriendInvitations(roomInvitationsResult.data),
        requests: normalizeFriendRequests(requestsResult.data),
      }))
      return { error: null }
    } catch (error) {
      if (!isCurrent()) return { error: null, stale: true }
      const message = mapFriendError(error)
      setState((current) => ({ ...current, error: message, loading: false }))
      return { error: message }
    }
  }), [userId])
  const loadAll = useCallback((options) => loader.run(options), [loader])

  useEffect(() => {
    loader.activate()
    const timeoutId = setTimeout(() => { void loadAll() }, 0)
    let debounceId
    const invalidate = () => {
      clearTimeout(debounceId)
      debounceId = setTimeout(() => { void loadAll({ invalidate: true }) }, 150)
    }
    const channel = supabase && userId ? supabase.channel(`friends:${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships', filter: `requester_id=eq.${userId}` }, invalidate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships', filter: `recipient_id=eq.${userId}` }, invalidate)
      .subscribe((status) => { if (status === 'SUBSCRIBED') invalidate() }) : null
    return () => {
      clearTimeout(timeoutId)
      clearTimeout(debounceId)
      loader.dispose()
      if (channel) void supabase.removeChannel(channel)
    }
  }, [loadAll, loader, userId])

  const searchByCode = useCallback(async (value) => {
    const version = scope.nextSearch()
    const isCurrent = () => loader.isCurrent() && scope.isSearchCurrent(version)
    const code = normalizeFriendCode(value)
    if (!code) {
      setState((current) => ({ ...current, searchError: '친구 코드를 DG-XXXXXX 형식으로 입력해 주세요.', searchResult: null }))
      return { data: null, error: 'invalid_friend_code' }
    }
    if (!supabase || !userId) return { data: null, error: 'not_authenticated' }

    setState((current) => ({ ...current, searchError: null, searchLoading: true, searchResult: null }))
    try {
      const { data, error } = await supabase.rpc('find_profile_by_friend_code', { p_friend_code: code })
      if (!isCurrent()) return { data: null, error: null, stale: true }
      if (error) {
        const message = mapFriendError(error)
        setState((current) => ({ ...current, searchError: message, searchLoading: false }))
        return { data: null, error: message }
      }
      const row = getFirstRpcRow(data)
      const result = row?.user_id && row?.display_name
        ? { id: row.user_id, name: row.display_name, avatarUrl: row.avatar_url ?? null }
        : null
      setState((current) => ({ ...current, searchError: result ? null : '검색 결과를 확인하지 못했어요.', searchLoading: false, searchResult: result }))
      return { data: result, error: result ? null : 'friend_not_found' }
    } catch (error) {
      if (!isCurrent()) return { data: null, error: null, stale: true }
      const message = mapFriendError(error)
      setState((current) => ({ ...current, searchError: message, searchLoading: false }))
      return { data: null, error: message }
    }
  }, [loader, scope, userId])

  const runMutation = useCallback(async (operation) => {
    if (!supabase || !userId) return { error: '로그인 상태를 확인해 주세요.' }
    if (!scope.beginMutation()) return { error: '처리 중이에요. 잠시만 기다려 주세요.' }
    setState((current) => ({ ...current, error: null, saving: true }))
    try {
      const { data, error } = await operation()
      if (!loader.isCurrent()) return { data: null, error: null, stale: true }
      if (error) {
        const message = mapFriendError(error)
        setState((current) => ({ ...current, error: message, saving: false }))
        return { data: null, error: message }
      }

      const refreshed = await loadAll({ invalidate: true })
      if (refreshed.stale || !loader.isCurrent()) return { data: null, error: null, stale: true }
      if (refreshed.error) {
        setState((current) => ({ ...current, error: refreshed.error, saving: false }))
        return { data, error: refreshed.error }
      }
      setState((current) => ({ ...current, saving: false, error: null, searchError: null, searchResult: null }))
      return { data, error: null }
    } catch (error) {
      if (!loader.isCurrent()) return { data: null, error: null, stale: true }
      const message = mapFriendError(error)
      setState((current) => ({ ...current, error: message, saving: false }))
      return { data: null, error: message }
    } finally {
      scope.endMutation()
    }
  }, [loadAll, loader, scope, userId])

  const sendRequest = useCallback((recipientId) => runMutation(() => supabase.rpc('send_friend_request', { p_recipient_id: recipientId })), [runMutation])
  const respondRequest = useCallback((friendshipId, action) => runMutation(() => supabase.rpc('respond_friend_request', { p_friendship_id: friendshipId, p_action: action })), [runMutation])
  const cancelRequest = useCallback((friendshipId) => runMutation(() => supabase.rpc('cancel_friend_request', { p_friendship_id: friendshipId })), [runMutation])
  const removeFriend = useCallback((friendshipId) => runMutation(() => supabase.rpc('remove_friend', { p_friendship_id: friendshipId })), [runMutation])
  const acceptRoomInvitation = useCallback((invitationId) => runMutation(() => supabase.rpc('accept_room_friend_invitation', { p_invitation_id: invitationId })), [runMutation])
  const rejectRoomInvitation = useCallback((invitationId) => runMutation(() => supabase.rpc('reject_room_friend_invitation', { p_invitation_id: invitationId })), [runMutation])

  const visible = state.userId === userId ? state : initialState(userId)
  return {
    actions: { acceptRoomInvitation, cancelRequest, loadAll, rejectRoomInvitation, removeFriend, respondRequest, searchByCode, sendRequest },
    code: visible.code,
    error: visible.error,
    friends: visible.friends,
    loading: visible.loading,
    roomInvitations: visible.roomInvitations,
    requests: visible.requests,
    saving: visible.saving,
    searchError: visible.searchError,
    searchLoading: visible.searchLoading,
    searchResult: visible.searchResult,
  }
}
