import { useState } from 'react'
import { CHAT_MESSAGE_MAX_LENGTH, normalizeMessageInput } from './chatData.js'

function ChatInput({ disabled, onSend }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const submit = async (event) => {
    event.preventDefault()
    const content = normalizeMessageInput(value)
    if (!content) return setError('메시지를 입력해 주세요.')
    setError('')
    const result = await onSend(content)
    if (result?.error) return setError(result.error)
    setValue('')
  }
  return <form className="chat-input" noValidate onSubmit={submit}><div className="chat-input__row"><input aria-label="메시지 입력" disabled={disabled} maxLength={CHAT_MESSAGE_MAX_LENGTH} placeholder="메시지를 입력하세요" value={value} onChange={(event) => { setValue(event.target.value); setError('') }} /><button disabled={disabled || !value.trim()} type="submit" aria-label="메시지 전송">↑</button></div>{error && <p className="field-error" role="alert">{error}</p>}</form>
}

export default ChatInput
