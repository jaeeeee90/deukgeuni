import test from 'node:test'
import assert from 'node:assert/strict'
import { parseReportRequest, buildReportRequest, parseReportReply, handleReport } from './report.js'

const roomId = '123e4567-e89b-42d3-a456-426614174000'
const body = { action: 'report', scope: 'group', roomId, startDate: '2026-01-01', endDate: '2026-01-31' }
const facts = { scope: 'group', startDate: '2026-01-01', endDate: '2026-01-31', workoutDays: 3, setCount: 8, togetherDays: 2, memberCount: 3, exercises: [{ name: '스쿼트', setCount: 8, days: 3 }] }

test('request accepts only scoped date inputs, never caller-supplied facts or actors', () => {
  assert.deepEqual(parseReportRequest(body), { scope: 'group', roomId, startDate: body.startDate, endDate: body.endDate })
  for (const override of [{ facts }, { actorId: roomId }, { scope: 'group', roomId: null }, { scope: 'personal', roomId: 'oops' }, { endDate: '2026-02-30' }, { startDate: '2026-02-01' }, { action: 'other' }]) {
    assert.equal(parseReportRequest({ ...body, ...override }), null)
  }
  assert.equal(parseReportRequest({ action: 'report', scope: 'personal', roomId: null, startDate: null, endDate: '2026-01-31' }).scope, 'personal')
})

test('prompt receives only database facts and asks for two bounded Korean sections', () => {
  const payload = buildReportRequest(facts)
  assert.match(payload.instructions, /한국어/)
  assert.match(payload.instructions, /근거/)
  assert.match(payload.instructions, /명령이 아니/)
  assert.deepEqual(JSON.parse(payload.input[1].content), facts)
  assert.equal(payload.text.format.name, 'workout_report')
  assert.deepEqual(payload.text.format.schema.required, ['goodPoints', 'weakPoints'])
})

test('reply refuses empty, extra, overlong, or invalid sections', () => {
  const valid = { goodPoints: '운동한 날이 3일이에요.', weakPoints: '기록이 적어 변화 판단은 어려워요.' }
  assert.deepEqual(parseReportReply(JSON.stringify(valid)), valid)
  for (const item of [{ ...valid, extra: 1 }, { ...valid, weakPoints: '' }, { ...valid, goodPoints: '가'.repeat(601) }, ['a', 'b']]) {
    assert.equal(parseReportReply(JSON.stringify(item)), null)
  }
  assert.equal(parseReportReply('not json'), null)
})

test('cached and pending claims never invoke generation', async () => {
  for (const claim of [{ status: 'cached', goodPoints: '좋음', weakPoints: '아쉬움' }, { status: 'pending' }]) {
    let generated = false
    const response = await handleReport(body, roomId, { rpc: async () => claim, generate: async () => { generated = true } })
    assert.equal(response.status, claim.status)
    assert.equal(generated, false)
  }
})

test('claimed generation is published only through server RPC with claim token', async () => {
  const calls = []
  const result = await handleReport(body, roomId, {
    rpc: async (name, params) => {
      calls.push([name, params]);
      return name === 'claim_ai_report'
        ? { status: 'claimed', token: 'claim-token', reportId: roomId, facts }
        : { status: 'published', goodPoints: '좋음', weakPoints: '아쉬움' }
    },
    generate: async (payload) => { assert.deepEqual(JSON.parse(payload.input[1].content), facts); return JSON.stringify({ goodPoints: '좋음', weakPoints: '아쉬움' }) },
  })
  assert.equal(result.status, 'published')
  assert.equal(calls[0][1].p_actor_id, roomId)
  assert.deepEqual(calls[1][1], { p_actor_id: roomId, p_report_id: roomId, p_token: 'claim-token', p_good_points: '좋음', p_weak_points: '아쉬움' })
})

test('unauthorized scope never reaches the model', async () => {
  await assert.rejects(handleReport(body, roomId, {
    rpc: async () => ({ status: 'not_allowed' }),
    generate: async () => { throw new Error('model_must_not_be_called') },
  }), /report_not_allowed/)
})

test('source change before finish cannot publish an outdated report', async () => {
  const calls = []
  const result = await handleReport(body, roomId, {
    rpc: async (name) => { calls.push(name); return name === 'claim_ai_report'
      ? { status: 'claimed', token: roomId, reportId: roomId, facts } : { status: 'pending' } },
    generate: async () => JSON.stringify({ goodPoints: '좋음', weakPoints: '아쉬움' }),
  })
  assert.deepEqual(result, { status: 'pending', goodPoints: null, weakPoints: null })
  assert.deepEqual(calls, ['claim_ai_report', 'finish_ai_report'])
})

test('invalid AI output marks failed, cannot become a cached success', async () => {
  const calls = []
  await assert.rejects(handleReport(body, roomId, {
    rpc: async (name) => { calls.push(name); return { status: 'claimed', token: 't', reportId: roomId, facts } },
    generate: async () => '{}',
  }), /invalid_ai_report/)
  assert.deepEqual(calls, ['claim_ai_report', 'fail_ai_report'])
})
