import { signal, computed } from '@savix/runtime'
import { defineStore } from '@savix/store'

export const useCounter = defineStore(
  'counter',
  () => {
    const count = signal(0)
    const double = computed(() => count() * 2)

    function increment() {
      count.update((n) => n + 1)
    }

    return { count, double, increment }
  },
  { persist: true },
)
