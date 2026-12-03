import { describe, it, expect, vi } from 'vitest'
import { signal, computed, effect, effectScope, batch, untrack, isSignal, unwrap } from './index'

describe('signal', () => {
  it('reads and writes', () => {
    const s = signal(1)
    expect(s()).toBe(1)
    s.set(2)
    expect(s()).toBe(2)
  })

  it('updates from the current value', () => {
    const s = signal(1)
    s.update((n) => n + 1)
    expect(s()).toBe(2)
  })

  it('allows an empty initial value', () => {
    const s = signal<string>()
    expect(s()).toBeUndefined()
  })
})

describe('computed', () => {
  it('derives and caches', () => {
    const s = signal(2)
    const getter = vi.fn(() => s() * 2)
    const c = computed(getter)
    expect(c()).toBe(4)
    expect(c()).toBe(4)
    expect(getter).toHaveBeenCalledTimes(1)
    s.set(3)
    expect(c()).toBe(6)
    expect(getter).toHaveBeenCalledTimes(2)
  })

  it('is lazy', () => {
    const getter = vi.fn(() => 1)
    computed(getter)
    expect(getter).not.toHaveBeenCalled()
  })
})

describe('effect', () => {
  it('runs immediately and on change', () => {
    const s = signal(0)
    const seen: number[] = []
    effect(() => {
      seen.push(s())
    })
    s.set(1)
    s.set(2)
    expect(seen).toEqual([0, 1, 2])
  })

  it('skips when the value is unchanged', () => {
    const s = signal(0)
    const fn = vi.fn(() => {
      s()
    })
    effect(fn)
    s.set(0)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('stops on dispose', () => {
    const s = signal(0)
    const fn = vi.fn(() => {
      s()
    })
    const stop = effect(fn)
    stop()
    s.set(1)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('runs cleanup before re-run and on dispose', () => {
    const s = signal(0)
    const cleanup = vi.fn()
    const stop = effect(() => {
      s()
      return cleanup
    })
    s.set(1)
    expect(cleanup).toHaveBeenCalledTimes(1)
    stop()
    expect(cleanup).toHaveBeenCalledTimes(2)
  })

  it('does not glitch on diamond dependencies', () => {
    const a = signal(1)
    const b = computed(() => a() + 1)
    const c = computed(() => a() * 2)
    const seen: number[] = []
    effect(() => {
      seen.push(b() + c())
    })
    a.set(2)
    expect(seen).toEqual([4, 7])
  })
})

describe('batch', () => {
  it('notifies once', () => {
    const a = signal(1)
    const b = signal(1)
    const fn = vi.fn(() => {
      a()
      b()
    })
    effect(fn)
    batch(() => {
      a.set(2)
      b.set(2)
    })
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('returns the callback result', () => {
    expect(batch(() => 42)).toBe(42)
  })
})

describe('untrack and peek', () => {
  it('untrack does not subscribe', () => {
    const s = signal(0)
    const fn = vi.fn(() => {
      untrack(s)
    })
    effect(fn)
    s.set(1)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('peek does not subscribe', () => {
    const s = signal(0)
    const fn = vi.fn(() => {
      s.peek()
    })
    effect(fn)
    s.set(1)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('update inside an effect does not subscribe to itself', () => {
    const trigger = signal(0)
    const count = signal(0)
    const fn = vi.fn(() => {
      trigger()
      count.update((n) => n + 1)
    })
    effect(fn)
    count.set(10)
    expect(fn).toHaveBeenCalledTimes(1)
    trigger.set(1)
    expect(count()).toBe(11)
  })
})

describe('effectScope', () => {
  it('stops all inner effects', () => {
    const s = signal(0)
    const fn1 = vi.fn(() => {
      s()
    })
    const fn2 = vi.fn(() => {
      s()
    })
    const dispose = effectScope(() => {
      effect(fn1)
      effect(fn2)
    })
    dispose()
    s.set(1)
    expect(fn1).toHaveBeenCalledTimes(1)
    expect(fn2).toHaveBeenCalledTimes(1)
  })
})

describe('helpers', () => {
  it('isSignal detects signals and computeds', () => {
    expect(isSignal(signal(0))).toBe(true)
    expect(isSignal(computed(() => 0))).toBe(true)
    expect(isSignal(() => 0)).toBe(false)
    expect(isSignal(0)).toBe(false)
  })

  it('unwrap reads signals and passes plain values', () => {
    expect(unwrap(signal(5))).toBe(5)
    expect(unwrap(5)).toBe(5)
  })
})
