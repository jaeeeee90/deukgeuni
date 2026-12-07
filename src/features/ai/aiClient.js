import { supabase } from '../../lib/supabaseClient.js'
import { AI_FUNCTION_NAME, AI_MODEL, mapAiError, normalizeAiResult } from './aiClientCore.js'

export { AI_MODEL, mapAiError, normalizeAiResult }

export async function testAiConnection() {
  if (!supabase) return { data: null, error: '로그인 세션을 확인한 뒤 다시 시도해 주세요.' }
  const { data, error } = await supabase.functions.invoke(AI_FUNCTION_NAME, { body: {} })
  if (error) return { data: null, error: mapAiError(error) }
  const result = normalizeAiResult(data)
  if (!result) return { data: null, error: mapAiError(data) }
  return { data: result, error: null }
}
