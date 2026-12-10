import test from 'node:test'
import assert from 'node:assert/strict'
import { deferred, fakeClient, loadHook, tick } from '../rooms/hookTestHarness.js'

const entry = (id, room = 'room') => ({ id, room_id: room, workout_date: '2026-12-09', exercise_id: 'bench', workout_sets: [{ id: 'set', user_id: 'user', set_order: 1, recording_method: 'reps', reps: 2 }] })

test('workout mutations wait for a post-commit read and failed reads preserve workouts', async () => {
  const gate = deferred()
  let calls = 0
  let fail = false
  let delay = false
  const client = fakeClient(({ table }) => {
    if (table !== 'workout_entries') return { data: [], error: null }
    calls += 1
    if (delay) { delay = false; return gate.promise }
    return { data: [entry('entry')], error: fail ? new Error('offline') : null }
  })
  const { module, mount } = await loadHook(new URL('./useRemoteWorkoutStore.js', import.meta.url), client)
  const runner = mount(module.useRemoteWorkoutStore, ['room', 'user'])
  runner.render()
  await tick()
  let result = runner.render()
  assert.equal(result.state.exercises.length, 1)
  delay = true
  const before = result.actions.loadRoomData()
  await tick()
  const mutation = result.actions.removeSet('set', 'user')
  await tick()
  assert.equal(calls, 2)
  gate.resolve({ data: [], error: null })
  await Promise.all([before, mutation])
  assert.equal(calls, 3)
  result = runner.render()
  fail = true
  assert.ok((await result.actions.loadRoomData()).error)
  assert.equal(runner.render().state.exercises.length, 1)
  const channels = client.channels.filter((channel) => !channel.removed)
  assert.ok(channels.some((channel) => channel.handlers.some(({ config }) => config.table === 'workout_sets' && config.filter === 'entry_id=in.(entry)')))
  runner.unmount()
  assert.ok(client.channels.every((channel) => channel.removed))
})

test('room switch ignores pending workout reads and immediately hides prior room data', async () => {
  const gate = deferred()
  const client = fakeClient(({ table, filters }) => table === 'workout_entries' && filters.some(([key, value]) => key === 'room_id' && value === 'room') ? gate.promise : { data: [], error: null })
  const { module, mount } = await loadHook(new URL('./useRemoteWorkoutStore.js', import.meta.url), client)
  const runner = mount(module.useRemoteWorkoutStore, ['room', 'user'])
  let result = runner.render()
  const pending = result.actions.loadRoomData({ force: false })
  result = runner.render(['other', 'user'])
  assert.deepEqual(result.state.exercises, [])
  gate.resolve({ data: [entry('old')], error: null })
  assert.equal((await pending).stale, true)
  await tick()
  assert.deepEqual(runner.render().state.exercises, [])
  runner.unmount()
})

test('new room failure is loaded, not stuck loading, and old mutation errors are ignored', async () => {
  const gate = deferred()
  const client = fakeClient(({ filters }) => ({ data: [], error: filters.some(([, value]) => value === 'other') ? new Error('offline') : null }), () => gate.promise)
  const { module, mount } = await loadHook(new URL('./useRemoteWorkoutStore.js', import.meta.url), client)
  const runner = mount(module.useRemoteWorkoutStore, ['room', 'user'])
  runner.render()
  await tick()
  const pending = runner.render().actions.removeSet('set', 'user')
  runner.render(['other', 'user'])
  await tick()
  let result = runner.render()
  assert.equal(result.loaded, true)
  assert.equal(result.loading, false)
  assert.equal(result.saving, false)
  const currentError = result.error
  gate.resolve({ error: new Error('not_room_member') })
  assert.equal((await pending).stale, true)
  result = runner.render()
  assert.equal(result.error, currentError)
  runner.unmount()
})

test('set subscriptions rebind when entry ids change; PK deletes only refresh known sets', async () => {
  let currentId = 'first'
  let reads = 0
  const client = fakeClient(({ table }) => {
    if (table === 'workout_entries') { reads += 1; return { data: [entry(currentId)], error: null } }
    return { data: [], error: null }
  })
  const { module, mount } = await loadHook(new URL('./useRemoteWorkoutStore.js', import.meta.url), client)
  const runner = mount(module.useRemoteWorkoutStore, ['room', 'user'])
  runner.render()
  await tick()
  const result = runner.render()
  const previous = client.channels.at(-1)
  currentId = 'second'
  await result.actions.loadRoomData()
  runner.render()
  assert.equal(previous.removed, true)
  const current = client.channels.at(-1)
  assert.ok(current.handlers.some(({ config }) => config.table === 'workout_sets' && config.filter === 'entry_id=in.(second)'))
  const deletion = current.handlers.find(({ config }) => config.table === 'workout_sets' && config.event === 'DELETE')
  const count = reads
  deletion.callback({ old: { id: 'unrelated' }, eventType: 'DELETE' })
  await new Promise((done) => setTimeout(done, 100))
  assert.equal(reads, count)
  deletion.callback({ old: { id: 'set' }, eventType: 'DELETE' })
  await new Promise((done) => setTimeout(done, 100))
  assert.equal(reads, count + 1)
  runner.unmount()
})
