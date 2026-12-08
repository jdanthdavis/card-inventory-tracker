import { expect, it } from 'vitest'
import markdown from '../rules.md?raw'
import { parseRules } from './rules'
import { PAYMENT_METHODS } from './types'

it('joins wrapped lines and ignores anything else', () => {
  expect(parseRules('<!-- note -->\n## A\n- one\n  more\n\n- two\n## B\n- three')).toEqual([
    { title: 'A', rules: ['one more', 'two'] },
    { title: 'B', rules: ['three'] },
  ])
})

it('shows every line of the rules file', () => {
  const sections = parseRules(markdown)
  const shown = sections.flatMap((s) => [`## ${s.title}`, ...s.rules.map((rule) => `- ${rule}`)]).join(' ')
  const written = markdown.replace(/<!--.*?-->/s, '').replace(/\s+/g, ' ').trim()
  expect(shown).toBe(written)
  expect(sections.every((s) => s.rules.length > 0)).toBe(true)
})

it('names the same payment methods the app offers', () => {
  const rule = parseRules(markdown).flatMap((s) => s.rules).find((r) => r.startsWith('Payment methods'))
  for (const method of PAYMENT_METHODS) expect(rule).toContain(method)
})
