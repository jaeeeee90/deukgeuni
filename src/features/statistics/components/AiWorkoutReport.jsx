import { useState } from 'react'
import { supabase } from '../../../lib/supabaseClient.js'
import { createReportPayload, reportResult, aiErrorMessage } from '../../ai/aiRequests.js'
import { invokeAi } from '../../ai/aiTransport.js'

function AiWorkoutReport({ scope, roomId, range, userId }) {
  const [state, setState] = useState({ status: 'idle', result: null, message: '' })
  const generate = async () => {
    const payload = createReportPayload(scope, roomId, range)
    if (!payload || !supabase || !userId) { setState({ status: 'error', result: null, message: '로그인 상태와 운동방을 확인해 주세요.' }); return }
    setState({ status: 'loading', result: null, message: '' })
    try {
      const response = await invokeAi(supabase, payload)
      if (response.status === 'pending') { setState({ status: 'pending', result: null, message: '이미 리포트를 생성 중이에요. 잠시 후 다시 확인해 주세요.' }); return }
      const result = reportResult(response)
      if (!result) throw { code: 'invalid_ai_response' }
      setState({ status: 'success', result, message: response.status === 'cached' ? '기록이 같아 이전 리포트를 보여드려요.' : '' })
    } catch (error) {
      setState({ status: 'error', result: null, message: aiErrorMessage(error) })
    }
  }
  const isLoading = state.status === 'loading'
  return <section className="ai-workout-report" aria-label={`${scope === 'personal' ? '개인' : '그룹'} AI 운동 리포트`}>
    <div className="ai-workout-report__heading"><div><p className="statistics-kicker">AI REPORT</p><h2>{scope === 'personal' ? '나의' : '우리 방'} AI 운동 리포트</h2></div><button type="button" disabled={isLoading} onClick={generate}>{isLoading ? '생성 중…' : state.result ? '리포트 다시 확인' : 'AI 리포트 생성'}</button></div>
    <p className="statistics-help">선택한 기간과 운동방의 실제 운동 기록으로 작성해요. AI 친구의 가상 세트는 제외합니다.</p>
    {isLoading && <p className="statistics-status" role="status">운동 기록을 분석하고 있어요. 잠시 기다려 주세요.</p>}
    {(state.status === 'error' || state.status === 'pending') && <p className="statistics-error" role="alert">{state.message}</p>}
    {state.status === 'success' && <><p className="statistics-status" role="status">{state.message}</p><div className="ai-workout-report__sections"><section><h3>잘한 점</h3><p>{state.result.goodPoints}</p></section><section><h3>부족한 점</h3><p>{state.result.weakPoints}</p></section></div></>}
  </section>
}

export default AiWorkoutReport
