import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const rule = (css, selector) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@import[^;]+;/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter(([, selectors]) => selectors.split(',').some((value) => value.trim() === selector))
  .map(([, , body]) => body).join('\n')
const base = read('./index.css')
const app = read('./App.css')

test('the app uses a self-hosted Pretendard Variable body stack and inherited form fonts', () => {
  assert.match(base, /@import\s+url\(['"]\/fonts\/pretendard\/pretendard-variable\.css['"]\)/)
  assert.match(rule(base, ':root'), /--font-body:\s*['"]Pretendard Variable['"],\s*Pretendard,/)
  assert.match(rule(base, ':root'), /font-family:\s*var\(--font-body\)/)
  for (const tag of ['button', 'input', 'textarea', 'select']) {
    assert.match(rule(base, tag), /font-family:\s*inherit/)
  }
  assert.doesNotMatch(base, /fonts\.googleapis\.com|fonts\.gstatic\.com/)
})

test('legacy body font overrides are removed except explicit brand and icon rules', () => {
  const allowed = new Set(['.welcome-wordmark', '.splash-wordmark', '.brand-mark', '.auth-brand-mark', '.auth-page #auth-title', '.brand-sparkle', '.bottom-nav__icon'])
  for (const path of ['./App.css', './features/statistics/statistics.css', './features/chat/chat.css']) {
    const css = read(path)
    for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/font-family:/.test(body) || /font-family:\s*(?:inherit|var\(--font-body\))/.test(body)) continue
      for (const selector of selectors.split(',')) assert.ok(allowed.has(selector.trim()), `Unexpected font override: ${selector.trim()}`)
    }
  }
})

test('home and splash wordmarks retain their original brand typography', () => {
  for (const selector of ['.welcome-wordmark', '.splash-wordmark']) {
    const body = rule(app, selector)
    assert.match(body, /font-family:\s*'DM Sans',\s*'Apple SD Gothic Neo',\s*sans-serif/)
    assert.match(body, /font-weight:\s*800/)
    assert.match(body, /line-height:\s*1;/)
  }
  assert.match(rule(app, '.auth-page #auth-title'), /font-family:\s*'Gowun Dodum',\s*sans-serif/)
})

test('Pretendard uses official local WOFF2 variable subsets with unicode ranges and a license', () => {
  const cssURL = new URL('../public/fonts/pretendard/pretendard-variable.css', import.meta.url)
  assert.ok(existsSync(cssURL), 'Self-hosted Pretendard CSS is missing')
  const css = readFileSync(cssURL, 'utf8')
  const faces = [...css.matchAll(/@font-face\s*\{([^}]+)\}/g)]
  assert.ok(faces.length > 1)
  for (const [, face] of faces) {
    assert.match(face, /font-family:\s*'Pretendard Variable'/)
    assert.match(face, /font-weight:\s*45 920/)
    assert.match(face, /unicode-range:/)
    const source = face.match(/url\(([^)]+)\)/)?.[1]
    assert.ok(source && !/^https?:/.test(source))
    const font = readFileSync(new URL(source, cssURL))
    assert.equal(font.subarray(0, 4).toString(), 'wOF2')
  }
  assert.ok(existsSync(new URL('../public/fonts/pretendard/OFL.txt', import.meta.url)))
  assert.ok(fileURLToPath(cssURL).endsWith('pretendard-variable.css'))
})
