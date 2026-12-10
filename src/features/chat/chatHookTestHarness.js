// Minimal deterministic hook runner for these data hooks (no DOM or packages).
// Effects/dependencies/cleanup run; network and React scheduling are local fakes.
import { readFile } from 'node:fs/promises'

const key = '__chatHookTest'
let serial = 0
export async function loadHook(path, client) {
  const runtime = { current: null, client }
  const id = `${key}${serial++}`
  globalThis[id] = runtime
  const react = `const runtime=globalThis[${JSON.stringify(id)}];
    export const useState=(...a)=>runtime.current.state(...a);
    export const useRef=(...a)=>runtime.current.ref(...a);
    export const useMemo=(...a)=>runtime.current.memo(...a);
    export const useCallback=(fn,deps)=>runtime.current.memo(()=>fn,deps);
    export const useEffect=(...a)=>runtime.current.effect(...a);
    export const useLayoutEffect=useEffect;`
  const reactUrl = `data:text/javascript,${encodeURIComponent(react)}`
  let input = await readFile(path, 'utf8')
  if (path.pathname.endsWith('.jsx')) {
    const { transformWithOxc } = await import('vite')
    const sessionPath = new URL('../../hooks/useSessionState.js', path)
    const session = (await readFile(sessionPath, 'utf8'))
      .replace(/from 'react'/g, `from '${reactUrl}'`)
      .replace(/from '(\.\.?\/[^']+)'/g, (_all, relative) => `from '${new URL(relative, sessionPath).href}'`)
    input = input.replace("from '../../hooks/useSessionState.js'", `from 'data:text/javascript,${encodeURIComponent(session).replaceAll("'", '%27')}'`)
    input = (await transformWithOxc(input, path.pathname, { jsx: { runtime: 'automatic' } })).code
    input = input.replace(/from "react\/jsx-runtime"/g, `from '${import.meta.resolve('react/jsx-runtime')}'`)
  }
  const source = input
    .replace(/from ['"]react['"]/g, `from '${reactUrl}'`)
    .replace(/import \{ supabase \} from '[^']+'/g, `const supabase = globalThis[${JSON.stringify(id)}].client`)
    .replace(/from ['"](\.\.?\/[^'"]+)['"]/g, (_all, relative) => `from '${new URL(relative, path).href}'`)
  const module = await import(`data:text/javascript,${encodeURIComponent(source)}`)
  return {
    module,
    mount(hook, args) {
      const slots = []
      let index = 0
      let effects = []
      const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
      const runner = {
        state(initial) {
          const slot = index++
          if (!slots[slot]) slots[slot] = { value: typeof initial === 'function' ? initial() : initial }
          return [slots[slot].value, (next) => { slots[slot].value = typeof next === 'function' ? next(slots[slot].value) : next }]
        },
        ref(initial) { const slot = index++; return slots[slot] ??= { current: initial } },
        memo(create, deps) {
          const slot = index++
          if (!same(slots[slot]?.deps, deps)) slots[slot] = { deps, value: create() }
          return slots[slot].value
        },
        effect(create, deps) {
          const slot = index++
          if (!same(slots[slot]?.deps, deps)) effects.push(() => { slots[slot]?.cleanup?.(); slots[slot] = { deps, cleanup: create() } })
        },
        render(nextArgs = args) {
          args = nextArgs; index = 0; effects = []; runtime.current = runner
          const result = hook(...args)
          for (const effect of effects) effect()
          return result
        },
        unmount() { for (const slot of slots) slot?.cleanup?.(); delete globalThis[id] },
      }
      return runner
    },
  }
}

export function fakeClient(read, rpc = async () => ({ error: null })) {
  const channels = []
  return {
    channels, rpc,
    from(table) {
      const query = { table, filters: [] }
      const builder = {
        select(value) { query.select = value; return this },
        eq(column, value) { query.filters.push([column, value]); return this },
        in(column, value) { query.filters.push([column, value]); return this },
        range() { return this }, or(value) { query.cursor = value; return this },
        insert(value) { query.insert = value; return this }, single() { return this },
        is() { return this }, order() { return this }, maybeSingle() { return this },
        then(resolve, reject) { return Promise.resolve().then(() => read(query)).then(resolve, reject) },
      }
      return builder
    },
    channel(name) {
      const channel = { name, handlers: [], removed: false,
        on(_event, config, callback) { this.handlers.push({ config, callback }); return this },
        subscribe(callback) { this.onStatus = callback; return this },
      }
      channels.push(channel)
      return channel
    },
    removeChannel(channel) { channel.removed = true },
  }
}

export const tick = () => new Promise((done) => setTimeout(done, 5))
export function deferred() {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}
