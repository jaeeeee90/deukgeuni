import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const cssPath = fileURLToPath(new URL('./App.css', import.meta.url))
const css = readFileSync(cssPath, 'utf8')

test('danger action text stays readable in every delete confirmation dialog', () => {
  const matches = [...css.matchAll(/\.danger-action\s*\{([^}]*)\}/g)]
  const finalRule = matches.at(-1)?.[1] ?? ''

  assert.match(finalRule, /color:\s*#FFFFFF/)
  assert.match(finalRule, /font-weight:\s*600/)
})
