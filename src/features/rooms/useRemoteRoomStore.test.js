import test from 'node:test'
import assert from 'node:assert/strict'
import { deferred, fakeClient, loadHook, tick } from './hookTestHarness.js'

const roomRow = (id) => ({ id, name: id, symbol: '💪', color: 'peach', creator_id: 'user', room_members: [] })

test('room read preserves cards after second-stage failures and discards prior user reads', async () => {
  const late = deferred()
  let lateAi = false
  let failAi = false
  const client = fakeClient(({ table }) => {
    if (table === 'rooms') return { data: [roomRow('room')], error: null }
    if (table === 'room_ai_friends') return lateAi ? late.promise : { data: [{ room_id: 'room', enabled_since: 'date' }], error: failAi ? new Error('offline') : null }
    return { data: [{ id: 'entry', room_id: 'room', exercise_name: '스쿼트' }], error: null }
  })
  const { module, mount } = await loadHook(new URL('./useRemoteRoomStore.js', import.meta.url), client)
  const runner = mount(module.useRemoteRoomStore, [{ id: 'user' }])
  runner.render()
  await tick()
  let result = runner.render()
  assert.equal(result.rooms[0].virtualFriendJoined, true)
  assert.deepEqual(result.rooms[0].exercises, ['스쿼트'])
  failAi = true
  assert.ok((await result.actions.loadRooms({ force: true })).error)
  result = runner.render()
  assert.equal(result.rooms[0].virtualFriendJoined, true)
  lateAi = true
  const pending = result.actions.loadRooms({ force: true })
  await tick()
  runner.render([{ id: 'other' }])
  late.resolve({ data: [], error: null })
  assert.equal((await pending).stale, true)
  runner.unmount()
  assert.ok(client.channels.every((channel) => channel.removed))
})

test('old room mutation completion never clears the new room saving flag or writes errors', async () => {
  const rpcGate = deferred()
  const client = fakeClient(({ table }) => ({ data: table === 'rooms' ? [roomRow('room')] : [], error: null }), () => rpcGate.promise)
  const { module, mount } = await loadHook(new URL('./useRemoteRoomStore.js', import.meta.url), client)
  const runner = mount(module.useRemoteRoomStore, [{ id: 'user' }])
  runner.render()
  await tick()
  let result = runner.render()
  const pending = result.actions.deleteRoom('room')
  runner.render([{ id: 'other' }])
  await tick()
  rpcGate.resolve({ error: new Error('old user failed') })
  await pending
  result = runner.render()
  assert.equal(result.error, null)
  runner.unmount()
})
