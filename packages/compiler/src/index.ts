/**
 * @savix/compiler — compiles `.savix` single-file components.
 *
 * ```html
 * <script setup lang="ts">
 * import { signal } from '@savix/runtime'
 * const count = signal(0)
 * </script>
 *
 * <template>
 *   <button @click="count++">{{ count }}</button>
 * </template>
 *
 * <style>button { color: red }</style>
 * ```
 *
 * compiles to an ES module whose default export is the component function.
 */
import { parse, NodeTypes } from '@vue/compiler-dom'
import type { ElementNode } from '@vue/compiler-dom'
import { camelize, capitalize } from '@vue/shared'
import { analyzeScript } from './script.js'
import { genBlock, parseTemplate, type CodegenContext } from './template.js'
import { compileScopedStyle, hashId, scopeAttribute } from './style.js'
import type { BindingKind } from './expression.js'

export { rewriteExpression, rewriteStatements, type BindingKind } from './expression.js'
export { analyzeScript } from './script.js'
export { compileScopedStyle, hashId, scopeAttribute } from './style.js'

export interface CompileOptions {
  /** Used in error messages and to name the component. */
  filename?: string
  /** Module the generated code imports helpers from. Default `@savix/runtime`. */
  runtimeModule?: string
}

export interface StyleBlock {
  /** CSS. Already scoped for `<style scoped>` without a preprocessor `lang`. */
  content: string
  lang: string | undefined
  scoped: boolean
}

export interface CompileResult {
  /** ES module source. TypeScript if any script block uses `lang="ts"`. */
  code: string
  /** `ts` or `js`: the language of `code`. */
  lang: 'ts' | 'js'
  styles: StyleBlock[]
  /** Scope id when any `<style scoped>` exists (`data-s-<scopeId>`). */
  scopeId: string | undefined
  /** Non-fatal problems, e.g. scoped styles with a preprocessor. */
  warnings: string[]
}

export function compile(source: string, options: CompileOptions = {}): CompileResult {
  const filename = options.filename ?? 'anonymous.savix'
  const runtime = options.runtimeModule ?? '@savix/runtime'
  const fail = (message: string): never => {
    throw new Error(`[savix] ${filename}: ${message}`)
  }

  const sfc = parse(source, { parseMode: 'sfc', comments: false })
  let setup: ElementNode | undefined
  let plain: ElementNode | undefined
  let templateEl: ElementNode | undefined
  const styles: StyleBlock[] = []

  for (const node of sfc.children) {
    if (node.type !== NodeTypes.ELEMENT) continue
    const attrs = attrMap(node)
    if (node.tag === 'script') {
      if ('setup' in attrs) {
        if (setup) fail('only one <script setup> is allowed')
        setup = node
      } else {
        if (plain) fail('only one <script> is allowed')
        plain = node
      }
    } else if (node.tag === 'template') {
      if (templateEl) fail('only one <template> is allowed')
      templateEl = node
    } else if (node.tag === 'style') {
      styles.push({ content: innerSource(source, node), lang: attrs.lang, scoped: 'scoped' in attrs })
    }
  }

  const isTs = [setup, plain].some((n) => n && /^tsx?$/.test(attrMap(n).lang ?? ''))
  const script = analyzeScript(setup ? innerSource(source, setup) : '')

  const warnings: string[] = []
  const scopeId = styles.some((st) => st.scoped) ? hashId(filename) : undefined
  for (const style of styles) {
    if (!style.scoped) continue
    if (style.lang && style.lang !== 'css') {
      warnings.push(`<style scoped lang="${style.lang}"> is not supported yet; the styles are global`)
      continue
    }
    style.content = compileScopedStyle(style.content, scopeId!)
  }

  const scope = new Map<string, BindingKind>(script.bindings)
  const ctx: CodegenContext = {
    filename,
    helpers: new Set(),
    hoisted: [],
    uid: 0,
    scopeAttr: scopeId ? scopeAttribute(scopeId) : undefined,
  }
  const body = templateEl ? genBlock(parseTemplate(innerSource(source, templateEl)), scope, ctx) : 'null'

  const name = componentName(filename)
  const propsParam = isTs ? '__props: any = {}' : '__props = {}'
  const emit = script.usesEmit
    ? isTs
      ? `  const __emit = (event: string, ...args: any[]) => { const h = __props['on' + event[0].toUpperCase() + event.slice(1)]; return h && h(...args) }\n`
      : `  const __emit = (event, ...args) => { const h = __props['on' + event[0].toUpperCase() + event.slice(1)]; return h && h(...args) }\n`
    : ''

  const helpers = [...ctx.helpers].sort().map((h) => (h === 'unwrap' ? 'unwrap as _u' : `${h} as _${h}`))
  const code = [
    helpers.length ? `import { ${helpers.join(', ')} } from ${JSON.stringify(runtime)}` : '',
    script.imports,
    plain ? innerSource(source, plain).trim() : '',
    ...ctx.hoisted,
    '',
    `export default function ${name}(${propsParam}) {`,
    emit + (script.body ? script.body + '\n' : ''),
    `  return ${body.replace(/\n/g, '\n  ')}`,
    `}`,
    '',
  ]
    .filter((line, i, all) => line !== '' || (i > 0 && all[i - 1] !== ''))
    .join('\n')

  return { code, lang: isTs ? 'ts' : 'js', styles, scopeId, warnings }
}

function attrMap(node: ElementNode): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {}
  for (const p of node.props) if (p.type === NodeTypes.ATTRIBUTE) out[p.name] = p.value?.content
  return out
}

/** Source text between the block's open and close tags. */
function innerSource(source: string, node: ElementNode): string {
  const full = node.loc.source
  const open = full.indexOf('>') + 1
  const close = full.lastIndexOf('</')
  return close > open ? full.slice(open, close) : ''
}

function componentName(filename: string): string {
  const base = filename.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, '')
  const name = capitalize(camelize(base.replace(/[^\w-]/g, '-')))
  return /^[A-Za-z_$]/.test(name) ? name : `Component${name}`
}
