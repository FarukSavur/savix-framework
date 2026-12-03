import { router, type Method, type VisitOptions, type Page, type Errors } from '@inertiajs/core'
import { batch, computed, signal, type Signal } from '@savix/runtime'

type FormData = Record<string, unknown>

export interface FormState<T extends FormData> {
  /** Validation errors from the server, by field. */
  readonly errors: Record<string, string>
  readonly hasErrors: boolean
  readonly processing: boolean
  /** Upload progress (0–100) while files are being sent. */
  readonly progress: number | null
  readonly wasSuccessful: boolean
  readonly recentlySuccessful: boolean
  /** True if any field differs from its default. */
  readonly isDirty: boolean
  /** Current field values as a plain object. */
  data(): T
  /** Change data before sending (e.g. add a field). */
  transform(fn: (data: T) => FormData): this
  submit(method: Method, url: string, options?: FormVisitOptions): void
  get(url: string, options?: FormVisitOptions): void
  post(url: string, options?: FormVisitOptions): void
  put(url: string, options?: FormVisitOptions): void
  patch(url: string, options?: FormVisitOptions): void
  delete(url: string, options?: FormVisitOptions): void
  /** Reset all fields, or the given ones, to their defaults. */
  reset(...fields: (keyof T)[]): void
  /** Make the current values the new defaults. */
  defaults(): void
  clearErrors(...fields: (keyof T)[]): void
  setError(field: keyof T | string, message: string): void
  cancel(): void
}

export type FormVisitOptions = Omit<VisitOptions, 'method' | 'data'>

export type Form<T extends FormData> = T & FormState<T>

/**
 * A form bound to Inertia visits. Fields are plain properties, so
 * `s-model="form.email"` works directly.
 *
 * ```ts
 * const form = useForm({ email: '', password: '' })
 * form.post('/login', { onSuccess: () => form.reset('password') })
 * ```
 */
export function useForm<T extends FormData>(initial: T): Form<T> {
  let defaults = clone(initial)
  const fields = new Map<string, Signal<unknown>>(Object.keys(initial).map((k) => [k, signal(clone(initial[k]))]))
  const errors = signal<Record<string, string>>({})
  const processing = signal(false)
  const progress = signal<number | null>(null)
  const wasSuccessful = signal(false)
  const recentlySuccessful = signal(false)
  const dirty = computed(() => [...fields].some(([k, s]) => JSON.stringify(s()) !== JSON.stringify(defaults[k])))
  let transform: (data: T) => FormData = (d) => d
  let cancelToken: { cancel: () => void } | null = null
  let recentTimer: ReturnType<typeof setTimeout> | undefined

  const data = () => Object.fromEntries([...fields].map(([k, s]) => [k, s()])) as T

  const submit = (method: Method, url: string, options: FormVisitOptions = {}) => {
    const payload = transform(data())
    router.visit(url, {
      // Like router.post/put/patch/delete: keep component state (and this form) by default.
      preserveState: method !== 'get',
      ...options,
      method,
      data: payload as VisitOptions['data'],
      onCancelToken: (token) => {
        cancelToken = token
        options.onCancelToken?.(token)
      },
      onStart: (visit) => {
        batch(() => {
          processing.set(true)
          wasSuccessful.set(false)
          recentlySuccessful.set(false)
        })
        return options.onStart?.(visit)
      },
      onProgress: (event) => {
        progress.set(event?.percentage ?? null)
        options.onProgress?.(event)
      },
      onSuccess: (page: Page) => {
        batch(() => {
          errors.set({})
          wasSuccessful.set(true)
          recentlySuccessful.set(true)
        })
        clearTimeout(recentTimer)
        recentTimer = setTimeout(() => recentlySuccessful.set(false), 2000)
        return options.onSuccess?.(page)
      },
      onError: (errs: Errors) => {
        errors.set({ ...(errs as Record<string, string>) })
        options.onError?.(errs)
      },
      onFinish: (visit) => {
        batch(() => {
          processing.set(false)
          progress.set(null)
        })
        cancelToken = null
        options.onFinish?.(visit)
      },
    })
  }

  const state: FormState<T> = {
    get errors() {
      return errors()
    },
    get hasErrors() {
      return Object.keys(errors()).length > 0
    },
    get processing() {
      return processing()
    },
    get progress() {
      return progress()
    },
    get wasSuccessful() {
      return wasSuccessful()
    },
    get recentlySuccessful() {
      return recentlySuccessful()
    },
    get isDirty() {
      return dirty()
    },
    data,
    transform(fn) {
      transform = fn
      return form
    },
    submit,
    get: (url, o) => submit('get', url, o),
    post: (url, o) => submit('post', url, o),
    put: (url, o) => submit('put', url, o),
    patch: (url, o) => submit('patch', url, o),
    delete: (url, o) => submit('delete', url, o),
    reset(...names) {
      const keys = names.length ? (names as string[]) : [...fields.keys()]
      batch(() => {
        for (const k of keys) fields.get(k)?.set(clone(defaults[k]))
      })
    },
    defaults() {
      defaults = clone(data())
    },
    clearErrors(...names) {
      if (!names.length) return errors.set({})
      const next = { ...errors() }
      for (const n of names) delete next[n as string]
      errors.set(next)
    },
    setError(field, message) {
      errors.set({ ...errors(), [field as string]: message })
    },
    cancel() {
      cancelToken?.cancel()
    },
  }

  const form = new Proxy(state as Form<T>, {
    get(target, key) {
      const field = fields.get(key as string)
      if (field) return field()
      return Reflect.get(target, key, form)
    },
    set(_, key, value) {
      const field = fields.get(key as string)
      if (!field) throw new Error(`[savix/inertia] "${String(key)}" is not a form field`)
      field.set(value)
      return true
    },
  })
  return form
}

function clone<V>(value: V): V {
  try {
    return structuredClone(value)
  } catch {
    return value
  }
}
