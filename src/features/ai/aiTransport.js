const safeCodes = new Set(['unauthorized', 'auth_required', 'ai_disabled', 'quota_exceeded', 'rate_limited', 'report_pending', 'report_not_allowed', 'room_event_not_allowed', 'invalid_ai_response', 'timeout', 'missing_api_key'])

async function errorCode(error) {
  const context = error?.context
  if (context instanceof Response) {
    try {
      const body = await context.clone().json()
      if (safeCodes.has(body?.code)) return body.code
    } catch { /* An unparseable response must not reach the UI. */ }
    if (context.status === 401) return 'unauthorized'
    if (context.status === 429) return 'quota_exceeded'
  }
  return 'ai_unavailable'
}

async function activeSession(client) {
  const { data } = await client.auth.getSession()
  const session = data?.session
  if (session && session.expires_at * 1000 > Date.now() + 60000) return session
  const refreshed = await client.auth.refreshSession()
  return refreshed.data?.session ?? null
}

export async function invokeAi(client, body) {
  if (!client || !await activeSession(client)) throw { code: 'unauthorized' }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 70000)
    try {
      const { data, error } = await client.functions.invoke('deukgeuni-ai', { body, signal: controller.signal })
      if (error || data?.success === false) {
        const code = error ? await errorCode(error) : (safeCodes.has(data?.code) ? data.code : 'ai_unavailable')
        if (code === 'unauthorized' && attempt === 0 && (await client.auth.refreshSession()).data?.session) continue
        throw { code }
      }
      if (!data?.success) throw { code: 'ai_unavailable' }
      return data
    } catch (error) {
      if (error?.name === 'AbortError') throw { code: 'timeout' }
      throw error
    } finally {
      clearTimeout(timer)
    }
  }
  throw { code: 'unauthorized' }
}
