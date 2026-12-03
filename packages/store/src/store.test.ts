// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { signal, computed, effect, render, createComponent, template, setText } from '@savix/runtime'
import { defineStore, resetStores } from './index'

const useCounter = defineStore('counter', () => {
  const count = signal(0)
  const items = signal<string[]>([])
  const double = computed(() => count() * 2)
  function inc() {
    count.update((n) => n + 1)
  }
  return { count, items, double, inc }
})

beforeEach(() => {
  resetStores()
  localStorage.clear()
})

describe('defineStore', () => {
  it('returns the same instance', () => {
    expect(useCounter()).toBe(useCounter())
  })

  it('exposes signals as plain properties', () => {
    const store = useCounter()
    store.inc()
    expect(store.count).toBe(1)
    expect(store.double).toBe(2)
    store.count = 10
    expect(store.double).toBe(20)
    expect(() => {
      ;(store as any).double = 1
    }).toThrow(/not a writable signal/)
  })

  it('is reactive in effects and components', () => {
    const store = useCounter()
    const seen: number[] = []
    effect(() => {
      seen.push(store.count)
    })
    store.inc()
    expect(seen).toEqual([0, 1])

    const root = document.createElement('div')
    render(() => {
      const p = template<HTMLParagraphElement>('<p> </p>')()
      setText(p.firstChild as Text, () => `${store.count} / ${store.double}`)
      return createComponent(() => p, {})
    }, root)
    store.inc()
    expect(root.textContent).toBe('2 / 4')
  })

  it('$reset restores initial values', () => {
    const store = useCounter()
    store.count = 5
    store.items = ['a']
    store.$reset()
    expect(store.count).toBe(0)
    expect(store.items).toEqual([])
  })

  it('$subscribe runs on changes and stops', () => {
    const store = useCounter()
    const fn = vi.fn()
    const stop = store.$subscribe(fn)
    expect(fn).not.toHaveBeenCalled()
    store.inc()
    expect(fn).toHaveBeenCalledTimes(1)
    stop()
    store.inc()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('keeps store effects alive outside components', () => {
    const log: number[] = []
    const useLogged = defineStore('logged', () => {
      const n = signal(0)
      effect(() => {
        log.push(n())
      })
      return { n }
    })
    const root = document.createElement('div')
    const unmount = render(() => (useLogged(), null), root)
    unmount()
    useLogged().n = 1
    expect(log).toEqual([0, 1])
  })

  it('persists selected signals', () => {
    const useSettings = defineStore('settings', () => ({ theme: signal('light'), temp: signal(0) }), { persist: ['theme'] })
    const s = useSettings()
    s.theme = 'dark'
    s.temp = 5
    expect(JSON.parse(localStorage.getItem('savix:settings')!)).toEqual({ theme: 'dark' })

    resetStores()
    const again = useSettings()
    expect(again.theme).toBe('dark')
    expect(again.temp).toBe(0)
  })

  it('$state exposes the raw signals', () => {
    const store = useCounter()
    store.$state.count.set(3)
    expect(store.count).toBe(3)
    expect(store.$id).toBe('counter')
  })
})
