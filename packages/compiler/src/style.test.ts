import { describe, it, expect } from 'vitest'
import { compileScopedStyle } from './style'

const s = (css: string) => compileScopedStyle(css, 'x1')

describe('compileScopedStyle', () => {
  it('scopes the last compound', () => {
    expect(s('.title { color: red }')).toBe('.title[data-s-x1] { color: red }')
    expect(s('ul li > a:hover {}')).toBe('ul li > a[data-s-x1]:hover {}')
    expect(s('p::first-line, h1 {}')).toBe('p[data-s-x1]::first-line, h1[data-s-x1] {}')
    expect(s(':hover {}')).toBe('[data-s-x1]:hover {}')
  })

  it('supports :deep()', () => {
    expect(s('.box :deep(.child) {}')).toBe('.box[data-s-x1] .child {}')
    expect(s(':deep(.child) {}')).toBe('[data-s-x1] .child {}')
  })

  it('leaves keyframes and nested rules alone, scopes inside media', () => {
    expect(s('@keyframes spin { from { a: b } to { a: c } }')).toBe('@keyframes spin { from { a: b } to { a: c } }')
    expect(s('@media (min-width: 1px) { .a {} }')).toBe('@media (min-width: 1px) { .a[data-s-x1] {} }')
    expect(s('.card { & .t {} }')).toBe('.card[data-s-x1] { & .t {} }')
  })
})
