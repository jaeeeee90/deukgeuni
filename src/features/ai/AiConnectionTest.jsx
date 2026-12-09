import { useRef, useState } from 'react'
import { testAiConnection } from './aiClient.js'

function AiConnectionTest() {
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const running = useRef(false)

  const runTest = async () => {
    if (running.current) return
    running.current = true
    setLoading(true)
    setResult(null)
    setError('')
    try {
      const response = await testAiConnection()
      if (response.error) setError(response.error)
      else setResult(response.data)
    } catch {
      setError('AI 연결 상태를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.')
    } finally {
      running.current = false
      setLoading(false)
    }
  }

  return <section className="ai-connection-card" aria-labelledby="ai-connection-heading">
    <div><p className="section-kicker">AI CONNECTION</p><h2 id="ai-connection-heading">득근이 AI 연결</h2><p>로그인 세션으로 Gemini 연결 상태만 확인해요.</p></div>
    <button className="secondary-action" disabled={loading} aria-busy={loading} type="button" onClick={runTest}>{loading ? '연결 확인 중…' : 'AI 연결 테스트'}</button>
    {result && <div className="ai-connection-result" role="status"><strong>연결 성공</strong><span>모델: {result.model}</span><p>{result.response}</p></div>}
    {error && <p className="field-error" role="alert">{error}</p>}
  </section>
}

export default AiConnectionTest
