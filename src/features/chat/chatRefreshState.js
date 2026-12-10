import { dedupeMessages } from './chatData.js'

export function mergeChatMessages(current, incoming) {
  return dedupeMessages([...current, ...incoming]).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) || String(a.id).localeCompare(String(b.id)))
}

export function applyChatPage(current, page, { older = false, pageSize = 30 } = {}) {
  return {
    ...current,
    messages: mergeChatMessages(current.messages, page),
    hasMore: older || !current.initialized ? page.length === pageSize : current.hasMore,
    initialized: true,
    kind: older ? 'older' : 'latest',
  }
}

export function shouldScrollToBottom({ initial = false, kind, nearBottom = false, changed = true }) {
  return initial || (changed && (kind === 'send' || (kind === 'realtime' && nearBottom)))
}

export function shouldRestoreChatScroll({ initialized, savedScrollTop }) {
  return !initialized && Number.isFinite(savedScrollTop) && savedScrollTop >= 0
}

export function captureChatScroll(list) {
  const top = list.getBoundingClientRect().top
  const anchor = [...list.querySelectorAll('[data-message-id]')].find((node) => node.getBoundingClientRect().bottom > top)
  return {
    id: anchor?.dataset.messageId,
    offset: anchor ? anchor.getBoundingClientRect().top - top : 0,
    scrollTop: list.scrollTop,
    nearBottom: list.scrollHeight - list.scrollTop - list.clientHeight <= 80,
  }
}

export function restoreChatScroll(list, snapshot) {
  const anchor = [...list.querySelectorAll('[data-message-id]')].find((node) => node.dataset.messageId === snapshot.id)
  if (anchor) list.scrollTop += anchor.getBoundingClientRect().top - list.getBoundingClientRect().top - snapshot.offset
  else list.scrollTop = snapshot.scrollTop
}

// A reconnect must run after an in-flight snapshot; ordinary repeated clicks coalesce.
export function createChatRequestQueue(run) {
  let active = null
  const pending = []
  function start(job) {
    active = job
    const finish = () => {
      active = null
      if (pending.length) start(pending.shift())
    }
    let result
    try { result = Promise.resolve(run(job.kind)) } catch (error) { result = Promise.reject(error) }
    result.then((result) => {
      finish()
      job.resolve(result)
    }, (error) => {
      finish()
      job.reject(error)
    })
  }
  return (kind = 'latest', { queueLatest = false } = {}) => {
    if (active?.kind === kind && !queueLatest) return active.promise
    const existing = pending.find((job) => job.kind === kind)
    if (existing) return existing.promise
    const job = { kind }
    job.promise = new Promise((resolve, reject) => { job.resolve = resolve; job.reject = reject })
    if (active) pending.push(job)
    else start(job)
    return job.promise
  }
}
