import { useRef, useState } from 'react'
import { useSessionState } from '../../hooks/useSessionState.js'
import { CHAT_MESSAGE_MAX_LENGTH, normalizeMessageInput } from './chatData.js'

function ChatInput({ disabled, draftKey, onSend }) {
  const [value, setValue] = useSessionState(draftKey, '')
  const submitting = useRef(false)
  const [error, setError] = useState('')
  const submit = async (event) => {
    event.preventDefault()
    const content = normalizeMessageInput(value)
    if (!content) return setError('메시지를 입력해 주세요.')
    setError('')
    if (disabled || submitting.current) return
    submitting.current = true
    try {
      const result = await onSend(content)
      if (result?.error || result?.stale) return setError(result.error || '대화를 다시 확인해 주세요.')
      setValue((current) => current === value ? '' : current)
    } catch {
      setError('메시지를 보내지 못했어요. 다시 시도해 주세요.')
    } finally {
      submitting.current = false
    }
  }
  return <form className="chat-input" noValidate onSubmit={submit}><div className="chat-input__row"><input aria-label="메시지 입력" disabled={disabled} maxLength={CHAT_MESSAGE_MAX_LENGTH} placeholder="메시지를 입력하세요" value={value} onChange={(event) => { setValue(event.target.value); setError('') }} /><button disabled={disabled || !value.trim()} type="submit" aria-label="메시지 전송">↑</button></div>{error && <p className="field-error" role="alert">{error}</p>}</form>
}

export default ChatInput
