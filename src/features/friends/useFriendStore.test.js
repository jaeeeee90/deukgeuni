import test from 'node:test'
import assert from 'node:assert/strict'
import { deferred, fakeClient, loadHook, tick } from '../rooms/hookTestHarness.js'

const friend = { friendship_id: 'friendship', friend_id: 'friend', display_name: '친구' }
const response = (name) => ({ data: name === 'get_my_friend_code' ? 'DG-ABC234' : name === 'list_friends' ? [friend] : [], error: null })

test('friend reload preserves code, list and search result during loading and failure', async () => {
  const gate = deferred()
  let delayed = false
  const client = fakeClient(() => ({}), (name) => name === 'find_profile_by_friend_code'
    ? { data: [{ user_id: 'search', display_name: '검색 친구' }], error: null }
    : delayed ? gate.promise : response(name))
  const { module, mount } = await loadHook(new URL('./useFriendStore.js', import.meta.url), client)
  const runner = mount(module.useFriendStore, [{ id: 'user' }])
  runner.render()
  await tick()
  let store = runner.render()
  await store.actions.searchByCode('DG-ABC234')
  store = runner.render()
  const before = { code: store.code, friends: store.friends, searchResult: store.searchResult }
  assert.equal(before.friends.length, 1)
  delayed = true
  const pending = store.actions.loadAll()
  store = runner.render()
  assert.equal(store.loading, true)
  assert.deepEqual({ code: store.code, friends: store.friends, searchResult: store.searchResult }, before)
  gate.resolve({ data: null, error: new Error('offline') })
  assert.ok((await pending).error)
  store = runner.render()
  assert.deepEqual({ code: store.code, friends: store.friends, searchResult: store.searchResult }, before)
  runner.unmount()
})

test('friends scopes hide previous user content immediately and ignore stale failed search', async () => {
  const search = deferred()
  const client = fakeClient(() => ({}), (name) => name === 'find_profile_by_friend_code' ? search.promise : response(name))
  const { module, mount } = await loadHook(new URL('./useFriendStore.js', import.meta.url), client)
  const runner = mount(module.useFriendStore, [{ id: 'user' }])
  runner.render()
  await tick()
  const pending = runner.render().actions.searchByCode('DG-ABC234')
  const switched = runner.render([{ id: 'other' }])
  assert.equal(switched.code, null)
  assert.deepEqual(switched.friends, [])
  await tick()
  search.resolve({ error: new Error('old user offline') })
  assert.equal((await pending).stale, true)
  assert.equal(runner.render().searchError, null)
  runner.unmount()
  assert.ok(client.channels.every((channel) => channel.removed))
})

test('friend subscription watches both relationship directions without filtering out state transitions', async () => {
  let reads = 0
  const client = fakeClient(() => ({}), (name) => { reads += 1; return response(name) })
  const { module, mount } = await loadHook(new URL('./useFriendStore.js', import.meta.url), client)
  const runner = mount(module.useFriendStore, [{ id: 'user' }])
  runner.render()
  await tick()
  const channel = client.channels[0]
  assert.deepEqual(channel.handlers.map(({ config }) => config), [
    { event: '*', schema: 'public', table: 'friendships', filter: 'requester_id=eq.user' },
    { event: '*', schema: 'public', table: 'friendships', filter: 'recipient_id=eq.user' },
  ])
  channel.onStatus('SUBSCRIBED')
  for (const { callback } of channel.handlers) callback({ new: { status: 'accepted' } })
  await new Promise((done) => setTimeout(done, 180))
  assert.equal(reads, 8)
  runner.unmount()
  assert.equal(channel.removed, true)
})
