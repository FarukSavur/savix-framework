import { describe, it, expect } from 'vitest'
import { rewriteExpression, rewriteStatements, type BindingKind } from './expression'

const scope = new Map<string, BindingKind>([
  ['count', 'signal'],
  ['item', 'signal'],
  ['total', 'maybe'],
  ['inc', 'plain'],
  ['title', 'prop'],
  ['raw', 'raw'],
])
const r = (src: string) => rewriteExpression(src, scope).code

describe('rewriteExpression', () => {
  it('reads signals', () => {
    expect(r('count')).toBe('count()')
    expect(r('count + 1')).toBe('count() + 1')
    expect(r('`n=${count}`')).toBe('`n=${count()}`')
  })

  it('leaves explicit calls and signal methods', () => {
    expect(r('count()')).toBe('count()')
    expect(r('count.set(count + 1)')).toBe('count.set(count() + 1)')
    expect(r('count.peek()')).toBe('count.peek()')
  })

  it('unwraps members of signals', () => {
    expect(r('item.name')).toBe('item().name')
    expect(r('item?.name')).toBe('item()?.name')
    expect(r('list[count]')).toBe('list[count()]')
  })

  it('rewrites assignments to set/update', () => {
    expect(r('count = 5')).toBe('count.set(5)')
    expect(r('count = count + 1')).toBe('count.set(count() + 1)')
    expect(r('count += 2')).toBe('count.update(_v => _v + (2))')
    expect(r('count++')).toBe('count.update(_v => _v + 1)')
    expect(r('--count')).toBe('count.update(_v => _v - 1)')
  })

  it('wraps maybe-signals with _u', () => {
    const out = rewriteExpression('total * 2', scope)
    expect(out.code).toBe('_u(total) * 2')
    expect(out.usesUnwrap).toBe(true)
    expect(r('total.length')).toBe('total.length')
  })

  it('maps props and leaves plain/raw/unknown names', () => {
    expect(r('title')).toBe('__props.title')
    expect(r('inc(raw, Math.max(1, x))')).toBe('inc(raw, Math.max(1, x))')
  })

  it('does not touch property keys and expands shorthand', () => {
    expect(r('{ count: 1 }')).toBe('{ count: 1 }')
    expect(r('{ count }')).toBe('{ count: count() }')
    expect(r('obj.count')).toBe('obj.count')
  })

  it('respects function parameters', () => {
    expect(r('(count) => count + 1')).toBe('(count) => count + 1')
    expect(r('items.map(x => x + count)')).toBe('items.map(x => x + count())')
  })

  it('skips TypeScript types', () => {
    expect(r('(count as number) + 1')).toBe('(count() as number) + 1')
  })

  it('throws readable errors', () => {
    expect(() => r('count +')).toThrow(/Invalid expression "count \+"/)
  })
})

describe('rewriteStatements', () => {
  it('rewrites several statements', () => {
    expect(rewriteStatements('count++; inc(count)', scope).code).toBe('count.update(_v => _v + 1); inc(count())')
  })
})
