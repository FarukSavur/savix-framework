/**
 * Template code generation.
 *
 * Each block of template nodes becomes:
 *   1. one static HTML string, parsed once and cloned (`_template`),
 *   2. references to the nodes that need work (`firstChild` / `nextSibling`),
 *   3. fine-grained bindings: `_setText`, `_bind`, `_on`, `_insert`.
 *
 * Every Vue AST child maps to exactly one DOM node in the HTML: elements to
 * elements, text to text, and every dynamic piece (interpolation, component,
 * s-if chain, s-for, slot) to an empty comment `<!>` used as an insert marker.
 */
import { parse, NodeTypes, ElementTypes } from '@vue/compiler-dom'
import type { ElementNode, TemplateChildNode, AttributeNode, DirectiveNode } from '@vue/compiler-dom'
import { camelize, capitalize, isVoidTag } from '@vue/shared'
import { parseExpression } from '@babel/parser'
import type { ArrowFunctionExpression, Node, ObjectPattern } from '@babel/types'
import { rewriteExpression, rewriteStatements, expressionType, type BindingKind } from './expression.js'

export interface CodegenContext {
  filename: string
  /** Runtime helpers used, by name (imported as `_name`). */
  helpers: Set<string>
  /** Module-scope declarations (templates). */
  hoisted: string[]
  uid: number
  /** `data-s-<id>` added to every native element when the component has `<style scoped>`. */
  scopeAttr?: string
}

type Scope = Map<string, BindingKind>

/** A normalized element prop: plain attribute or directive (from `:x`, `@x`, `v-x` or `s-x`). */
type Prop =
  | { kind: 'attr'; name: string; value: string | undefined }
  | { kind: 'dir'; name: string; arg: string | undefined; exp: string | undefined; modifiers: string[] }

export function parseTemplate(source: string): TemplateChildNode[] {
  return parse(source, { comments: false }).children
}

/** Generate a JS expression that creates the given nodes and returns a Renderable. */
export function genBlock(nodes: TemplateChildNode[], scope: Scope, ctx: CodegenContext): string {
  return new Block(ctx, scope).gen(nodes)
}

class Block {
  private decls: string[] = []
  private ops: string[] = []
  private refs = new Map<string, string>()

  constructor(
    private ctx: CodegenContext,
    private scope: Scope,
  ) {}

  private helper(name: string): string {
    this.ctx.helpers.add(name)
    return `_${name}`
  }

  private error(message: string): never {
    throw new Error(`[savix] ${this.ctx.filename}: ${message}`)
  }

  private expr(source: string, scope = this.scope): string {
    const out = rewriteExpression(source, scope)
    if (out.usesUnwrap) this.ctx.helpers.add('unwrap')
    return out.code
  }

  private stmts(source: string, scope = this.scope): string {
    const out = rewriteStatements(source, scope)
    if (out.usesUnwrap) this.ctx.helpers.add('unwrap')
    return out.code
  }

  gen(input: TemplateChildNode[]): string {
    const nodes = trimNodes(input)
    if (nodes.length === 0) return 'null'

    // Shortcuts that need no template.
    if (nodes.length === 1) {
      const node = nodes[0]
      if (node.type === NodeTypes.TEXT) return JSON.stringify(node.content)
      if (node.type === NodeTypes.INTERPOLATION) return `() => ${this.helper('toDisplayString')}(${this.expr(contentOf(node))})`
      if (node.type === NodeTypes.ELEMENT && isDynamicElement(node) && !structural(node)) {
        return this.dynamicElement(node)
      }
    }

    const single = nodes.length === 1 && nodes[0].type === NodeTypes.ELEMENT && !isDynamicElement(nodes[0] as ElementNode) && !structural(nodes[0] as ElementNode)
    const svg = nodes.some((n) => n.type === NodeTypes.ELEMENT && n.ns === 1 && n.tag !== 'svg')
    const html = single ? this.element(nodes[0] as ElementNode, []) : this.children(nodes, [])

    const id = ++this.ctx.uid
    const tmpl = `_tmpl$${id}`
    this.ctx.hoisted.push(`const ${tmpl} = /*#__PURE__*/ ${this.helper('template')}(${JSON.stringify(html)}${svg ? ', true' : ''})`)

    if (this.decls.length === 0 && this.ops.length === 0) return `${tmpl}()`
    return [`(() => {`, `  const _r = ${tmpl}()`, ...this.decls.map((d) => '  ' + d), ...this.ops.map((o) => '  ' + o), `  return _r`, `})()`].join(
      '\n',
    )
  }

  /** Variable referencing the node at `path` (child indexes from the block root). */
  private ref(path: number[]): string {
    if (path.length === 0) return '_r'
    const key = path.join('.')
    const cached = this.refs.get(key)
    if (cached) return cached
    const last = path[path.length - 1]
    const source =
      last === 0 ? `${this.ref(path.slice(0, -1))}.firstChild` : `${this.ref([...path.slice(0, -1), last - 1])}.nextSibling`
    const name = `_el$${++this.ctx.uid}`
    this.decls.push(`const ${name} = ${source}`)
    this.refs.set(key, name)
    return name
  }

  /** Emit HTML for sibling nodes under `parentPath`, grouping s-if chains. */
  private children(input: TemplateChildNode[], parentPath: number[]): string {
    const nodes = input.filter((n) => n.type !== NodeTypes.COMMENT)
    let html = ''
    let index = 0
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]
      const path = [...parentPath, index++]

      if (node.type === NodeTypes.TEXT) {
        html += escapeText(node.content)
        continue
      }
      if (node.type === NodeTypes.INTERPOLATION) {
        const marker = this.ref(path)
        this.ops.push(
          `${this.helper('insert')}(${marker}.parentNode, () => ${this.helper('toDisplayString')}(${this.expr(contentOf(node))}), ${marker})`,
        )
        html += '<!>'
        continue
      }
      if (node.type !== NodeTypes.ELEMENT) continue

      if (getDir(node, 'if')) {
        // Collect the chain: s-if, s-else-if..., s-else (whitespace between is dropped).
        const chain: ElementNode[] = [node]
        let j = i + 1
        while (j < nodes.length) {
          const next = nodes[j]
          if (next.type === NodeTypes.TEXT && !next.content.trim()) {
            j++
            continue
          }
          if (next.type === NodeTypes.ELEMENT && (getDir(next, 'else-if') || getDir(next, 'else'))) {
            chain.push(next)
            j++
            if (getDir(next, 'else')) break
            continue
          }
          break
        }
        i = j - 1
        const marker = this.ref(path)
        this.ops.push(`${this.helper('insert')}(${marker}.parentNode, ${this.ifChain(chain)}, ${marker})`)
        html += '<!>'
        continue
      }
      if (getDir(node, 'else-if') || getDir(node, 'else')) this.error(`s-else without a preceding s-if on <${node.tag}>`)

      if (getDir(node, 'for') || isDynamicElement(node)) {
        const marker = this.ref(path)
        this.ops.push(`${this.helper('insert')}(${marker}.parentNode, ${this.dynamicElement(node)}, ${marker})`)
        html += '<!>'
        continue
      }

      html += this.element(node, path)
    }
    return html
  }

  /** Components, slots, <template> wrappers and s-for elements: rendered via insert. */
  private dynamicElement(node: ElementNode): string {
    const forDir = getDir(node, 'for')
    if (forDir) return this.forList(node, forDir)
    if (node.tagType === ElementTypes.COMPONENT) return this.component(node)
    if (node.tagType === ElementTypes.SLOT) return this.slot(node)
    if (node.tag === "template") return genBlock(node.children, this.scope, this.ctx)
    return this.error(`unexpected dynamic element <${node.tag}>`)
  }

  private ifChain(chain: ElementNode[]): string {
    const branch = (el: ElementNode) => `() => ${this.branchBlock(el, ['if', 'else-if', 'else'])}`
    const last = chain[chain.length - 1]
    const otherwise = getDir(last, 'else') ? branch(last) : undefined
    const conditional = otherwise ? chain.slice(0, -1) : chain
    if (conditional.length === 1) {
      const cond = this.expr(dirExp(conditional[0], getDir(conditional[0], 'if')!))
      return `${this.helper('show')}(() => (${cond}), ${branch(conditional[0])}${otherwise ? `, ${otherwise}` : ''})`
    }
    const branches = conditional.map((el) => {
      const dir = getDir(el, 'if') ?? getDir(el, 'else-if')!
      return `[() => (${this.expr(dirExp(el, dir))}), ${branch(el)}]`
    })
    return `${this.helper('choose')}([${branches.join(', ')}]${otherwise ? `, ${otherwise}` : ''})`
  }

  /** The block for one branch / list item: the element without the given directives. */
  private branchBlock(el: ElementNode, remove: string[], scope = this.scope): string {
    const stripped = withoutDirs(el, remove)
    if (stripped.tag === "template" && !getDir(stripped, 'for') && !getDir(stripped, 'if')) {
      return genBlock(stripped.children, scope, this.ctx)
    }
    return genBlock([stripped], scope, this.ctx)
  }

  private forList(node: ElementNode, dir: Prop & { kind: 'dir' }): string {
    const exp = dir.exp ?? this.error(`s-for needs a value on <${node.tag}>`)
    const match = exp.match(/^\s*(?:\(\s*([\w$]+)\s*(?:,\s*([\w$]+)\s*)?\)|([\w$]+))\s+(?:in|of)\s+([\s\S]+)$/)
    if (!match) this.error(`invalid s-for "${exp}". Use "item in items" or "(item, index) in items"`)
    const item = match[1] ?? match[3]
    const index = match[2] ?? '_i'
    const each = this.expr(match[4])

    const itemScope: Scope = new Map(this.scope)
    itemScope.set(item, 'signal')
    itemScope.set(index, 'signal')
    const render = `(${item}, ${index}) => ${this.branchBlock(node, ['for', 'key'], itemScope)}`

    const keyProp = getProps(node).find((p) => p.kind === 'dir' && p.name === 'bind' && p.arg === 'key') as
      | (Prop & { kind: 'dir' })
      | undefined
    let key = ''
    if (keyProp) {
      const keyScope: Scope = new Map(this.scope)
      keyScope.set(item, 'raw')
      keyScope.set(index, 'raw')
      key = `, (${item}, ${index}) => (${this.expr(keyProp.exp ?? 'key', keyScope)})`
    }
    return `${this.helper('list')}(() => (${each}), ${render}${key})`
  }

  private component(node: ElementNode): string {
    const name = this.resolveComponent(node.tag)
    const entries: string[] = []
    const spreads: string[] = []

    for (const prop of getProps(node)) {
      if (prop.kind === 'attr') {
        if (prop.name === 'ref') this.error(`ref on components is not supported yet (<${node.tag}>)`)
        entries.push(`${JSON.stringify(camelize(prop.name))}: ${JSON.stringify(prop.value ?? true)}`)
        continue
      }
      switch (prop.name) {
        case 'bind': {
          if (!prop.arg) {
            spreads.push(this.expr(dirExp(node, prop)))
            break
          }
          const key = camelize(prop.arg)
          entries.push(`get ${JSON.stringify(key)}() { return (${this.expr(prop.exp ?? key)}) }`)
          break
        }
        case 'on': {
          if (!prop.arg) this.error(`@ needs an event name (<${node.tag}>)`)
          entries.push(`${JSON.stringify('on' + capitalize(camelize(prop.arg)))}: ${this.handler(prop.exp)}`)
          break
        }
        case 'model': {
          const exp = prop.exp ?? this.error(`s-model needs a value (<${node.tag}>)`)
          const key = prop.arg ?? 'modelValue'
          entries.push(`get ${JSON.stringify(key)}() { return (${this.expr(exp)}) }`)
          entries.push(`${JSON.stringify('onUpdate:' + key)}: ($v) => { ${this.stmts(`${exp} = $v`)} }`)
          break
        }
        case 'slot':
          break
        default:
          this.error(`directive s-${prop.name} is not supported on components (<${node.tag}>)`)
      }
    }

    // Slots: <template #name="props"> children become `name: (props) => block`;
    // the rest is the default slot, `children`. `#default="props"` may also sit
    // on the component tag itself.
    const slotFn = (exp: string | undefined, nodes: TemplateChildNode[]) => {
      const { param, scope } = this.slotParams(exp)
      return `(${param}) => ${genBlock(nodes, scope, this.ctx)}`
    }
    const defaults: TemplateChildNode[] = []
    for (const child of node.children) {
      const slotDir = child.type === NodeTypes.ELEMENT && child.tag === 'template' ? getDir(child, 'slot') : undefined
      if (slotDir && child.type === NodeTypes.ELEMENT) {
        const slotName = slotDir.arg ?? 'default'
        entries.push(`${JSON.stringify(slotName === 'default' ? 'children' : slotName)}: ${slotFn(slotDir.exp, child.children)}`)
      } else {
        defaults.push(child)
      }
    }
    if (trimNodes(defaults).length) entries.push(`"children": ${slotFn(getDir(node, 'slot')?.exp, defaults)}`)

    const props = `{ ${entries.join(', ')} }`
    if (spreads.length === 0) return `${this.helper('createComponent')}(${name}, ${props})`
    // v-bind="obj": merged under explicit props, which win.
    return `${this.helper('createComponent')}(${name}, ${this.helper('mergeProps')}(${spreads.map((x) => `(${x}) ?? {}`).join(', ')}, ${props}))`
  }

  private resolveComponent(tag: string): string {
    const candidates = [tag, capitalize(camelize(tag))]
    for (const c of candidates) if (this.scope.has(c)) return c
    return this.error(`unknown component <${tag}>. Did you import it in <script setup>?`)
  }

  /**
   * Slot parameters: `#item="{ item, index: i }"` reads `_sp.item` / `_sp.index`
   * lazily (slot props are getters, so they stay reactive); `#item="props"`
   * keeps the object.
   */
  private slotParams(exp: string | undefined): { param: string; scope: Scope } {
    const scope: Scope = new Map(this.scope)
    if (!exp || !exp.trim()) return { param: '', scope }
    let param: Node
    try {
      param = (parseExpression(`(${exp}) => 0`, { plugins: ['typescript'] }) as ArrowFunctionExpression).params[0] as Node
    } catch {
      return this.error(`invalid slot props "${exp}"`)
    }
    if (param.type === 'Identifier') {
      scope.set(param.name, 'plain')
      return { param: param.name, scope }
    }
    if (param.type !== 'ObjectPattern') this.error(`slot props must be a name or { a, b } (got "${exp}")`)
    const name = `_sp$${++this.ctx.uid}`
    for (const prop of (param as ObjectPattern).properties) {
      if (prop.type !== 'ObjectProperty' || prop.computed || prop.value.type !== 'Identifier') {
        this.error(`unsupported slot props pattern "${exp}". Use { a, b: alias }`)
      }
      const key = prop.key.type === 'Identifier' ? prop.key.name : (prop.key as { value: string }).value
      scope.set((prop.value as { name: string }).name, `access:${name}[${JSON.stringify(key)}]`)
    }
    return { param: name, scope }
  }

  private slot(node: ElementNode): string {
    const nameAttr = getProps(node).find((p) => p.kind === 'attr' && p.name === 'name') as (Prop & { kind: 'attr' }) | undefined
    const name = nameAttr?.value && nameAttr.value !== 'default' ? nameAttr.value : 'children'
    // Slot props: static attributes and `:bindings` (as getters, so they stay live).
    const slotProps: string[] = []
    for (const p of getProps(node)) {
      if (p.kind === 'attr' && p.name !== 'name') slotProps.push(`${JSON.stringify(camelize(p.name))}: ${JSON.stringify(p.value ?? true)}`)
      if (p.kind === 'dir' && p.name === 'bind' && p.arg) {
        slotProps.push(`get ${JSON.stringify(camelize(p.arg))}() { return (${this.expr(p.exp ?? camelize(p.arg))}) }`)
      }
    }
    const slot = `__props[${JSON.stringify(name)}]`
    const fallback = trimNodes(node.children).length ? genBlock(node.children, this.scope, this.ctx) : 'null'
    return `(${slot} ? ${slot}({ ${slotProps.join(', ')} }) : ${fallback})`
  }

  /** Emit HTML for a native element at `path`, plus its bindings. */
  private element(node: ElementNode, path: number[]): string {
    const props = getProps(node)
    let attrs = ''
    let ref: string | undefined
    const post: string[] = []

    const staticClass = props.find((p) => p.kind === 'attr' && p.name === 'class') as (Prop & { kind: 'attr' }) | undefined
    const hasDynamicClass = props.some((p) => p.kind === 'dir' && p.name === 'bind' && p.arg === 'class')

    for (const prop of props) {
      if (prop.kind === 'attr') {
        if (prop.name === 'ref') {
          ref = prop.value
          continue
        }
        if (prop.name === 'class' && hasDynamicClass) continue
        attrs += prop.value === undefined ? ` ${prop.name}` : ` ${prop.name}="${escapeAttr(prop.value)}"`
        continue
      }
      const el = () => this.ref(path)
      switch (prop.name) {
        case 'bind': {
          if (!prop.arg) {
            this.ops.push(`${this.helper('spread')}(${el()}, () => (${this.expr(dirExp(node, prop))}))`)
            break
          }
          if (prop.arg === 'ref') {
            this.ops.push(`${this.helper('ref')}(${el()}, ${this.refTarget(prop.exp ?? 'ref')})`)
            break
          }
          if (prop.arg === 'key') break
          let value = this.expr(prop.exp ?? camelize(prop.arg))
          if (prop.arg === 'class' && staticClass?.value) value = `[${JSON.stringify(staticClass.value)}, ${value}]`
          const name = prop.modifiers.includes('prop') ? '.' + camelize(prop.arg) : prop.arg
          this.ops.push(`${this.helper('bind')}(${el()}, ${JSON.stringify(name)}, () => (${value}))`)
          break
        }
        case 'on': {
          if (!prop.arg) this.error(`@ needs an event name (<${node.tag}>)`)
          const mods = prop.modifiers.length ? `, ${JSON.stringify(prop.modifiers)}` : ''
          this.ops.push(`${this.helper('on')}(${el()}, ${JSON.stringify(prop.arg)}, ${this.handler(prop.exp)}${mods})`)
          break
        }
        case 'model':
          ;(node.tag === 'select' ? post : this.ops).push(this.model(node, el(), prop))
          break
        case 'show':
          this.ops.push(
            `${this.helper('effect')}(() => { ${el()}.style.display = (${this.expr(dirExp(node, prop))}) ? '' : 'none' })`,
          )
          break
        case 'html':
          this.ops.push(`${this.helper('bind')}(${el()}, ".innerHTML", () => (${this.expr(dirExp(node, prop))}))`)
          break
        case 'text':
          this.ops.push(`${this.helper('bind')}(${el()}, ".textContent", () => (${this.expr(dirExp(node, prop))}))`)
          break
        case 'cloak':
        case 'pre':
        case 'once':
          break
        default:
          this.error(`unknown directive s-${prop.name} on <${node.tag}>`)
      }
    }
    // `ref="name"` names a binding; pass it as-is (a signal receives the element via `set`).
    if (ref) this.ops.push(`${this.helper('ref')}(${this.ref(path)}, ${this.refTarget(ref)})`)
    if (this.ctx.scopeAttr) attrs += ` ${this.ctx.scopeAttr}`

    const tag = node.tag
    if (isVoidTag(tag)) {
      this.ops.push(...post)
      return `<${tag}${attrs}>`
    }

    // A lone interpolation child becomes a text node bound directly.
    const kids = node.children.filter((c) => c.type !== NodeTypes.COMMENT)
    let inner: string
    if (kids.length === 1 && kids[0].type === NodeTypes.INTERPOLATION) {
      const text = this.ref([...path, 0])
      this.ops.push(`${this.helper('setText')}(${text}, () => (${this.expr(contentOf(kids[0]))}))`)
      inner = ' '
    } else {
      inner = this.children(node.children, path)
    }
    this.ops.push(...post)
    return `<${tag}${attrs}>${inner}</${tag}>`
  }

  private model(node: ElementNode, el: string, prop: Prop & { kind: 'dir' }): string {
    const exp = dirExp(node, prop)
    const get = this.expr(exp)
    const type = (getProps(node).find((p) => p.kind === 'attr' && p.name === 'type') as { value?: string } | undefined)?.value
    let read = '$event.target.value'
    if (prop.modifiers.includes('trim')) read += '.trim()'
    if (prop.modifiers.includes('number')) read = `Number(${read})`
    const set = (value: string) => `($event) => { const $v = ${value}; ${this.stmts(`${exp} = $v`)} }`

    if (node.tag === 'input' && type === 'checkbox') {
      return `${this.helper('bind')}(${el}, "checked", () => !!(${get})); ${this.helper('on')}(${el}, "change", ${set('$event.target.checked')})`
    }
    if (node.tag === 'input' && type === 'radio') {
      return `${this.helper('bind')}(${el}, "checked", () => (${get}) === ${el}.value); ${this.helper('on')}(${el}, "change", ${set(read)})`
    }
    const event = node.tag === 'select' || prop.modifiers.includes('lazy') ? 'change' : 'input'
    if (node.tag !== 'input' && node.tag !== 'textarea' && node.tag !== 'select') {
      this.error(`s-model is not supported on <${node.tag}>`)
    }
    return `${this.helper('bind')}(${el}, ".value", () => (${get}) ?? ''); ${this.helper('on')}(${el}, ${JSON.stringify(event)}, ${set(read)})`
  }

  /** A ref target: a bare binding name stays unwrapped; any other expression is rewritten. */
  private refTarget(exp: string): string {
    const name = exp.trim()
    if (/^[A-Za-z_$][\w$]*$/.test(name)) return this.scope.get(name) === 'prop' ? `__props.${name}` : name
    return this.expr(exp)
  }

  /** An event handler: a function reference, a function, or inline statements. */
  private handler(exp: string | undefined): string {
    if (!exp || !exp.trim()) return '() => {}'
    const type = expressionType(exp)
    if (
      type === 'Identifier' ||
      type === 'MemberExpression' ||
      type === 'OptionalMemberExpression' ||
      type === 'ArrowFunctionExpression' ||
      type === 'FunctionExpression'
    ) {
      // Handler references are evaluated once; do not unwrap them like values.
      const scope = new Map(this.scope)
      if (type === 'Identifier' && scope.get(exp.trim()) === 'maybe') scope.set(exp.trim(), 'plain')
      return this.expr(exp, scope)
    }
    return `($event) => { ${this.stmts(exp)} }`
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DIRECTIVE_ATTR = /^[sv]-([a-z-]+)(?::([^.]+))?((?:\.[\w-]+)*)$/

/** Normalize props: `s-x` attributes become directives; `v-x`, `:x`, `@x` already are. */
function getProps(node: ElementNode): Prop[] {
  return node.props.map((p): Prop => {
    if (p.type === NodeTypes.ATTRIBUTE) {
      const attr = p as AttributeNode
      const m = attr.name.match(DIRECTIVE_ATTR)
      if (m && attr.name.startsWith('s-')) {
        return { kind: 'dir', name: m[1], arg: m[2], exp: attr.value?.content, modifiers: m[3] ? m[3].slice(1).split('.') : [] }
      }
      return { kind: 'attr', name: attr.name, value: attr.value?.content }
    }
    const dir = p as DirectiveNode
    const arg = dir.arg && dir.arg.type === NodeTypes.SIMPLE_EXPRESSION ? dir.arg.content : undefined
    const exp = dir.exp && dir.exp.type === NodeTypes.SIMPLE_EXPRESSION ? dir.exp.content : undefined
    const modifiers = (dir.modifiers as unknown[]).map((m) => (typeof m === 'string' ? m : (m as { content: string }).content))
    return { kind: 'dir', name: dir.name, arg, exp, modifiers }
  })
}

function getDir(node: ElementNode, name: string): (Prop & { kind: 'dir' }) | undefined {
  return getProps(node).find((p) => p.kind === 'dir' && p.name === name) as (Prop & { kind: 'dir' }) | undefined
}

function dirExp(node: ElementNode, dir: Prop & { kind: 'dir' }): string {
  if (!dir.exp || !dir.exp.trim()) throw new Error(`[savix] s-${dir.name} needs a value on <${node.tag}>`)
  return dir.exp
}

/** Copy of `node` without the given directives (and `:key` when 'key' is listed). */
function withoutDirs(node: ElementNode, names: string[]): ElementNode {
  const props = node.props.filter((p) => {
    if (p.type === NodeTypes.ATTRIBUTE) {
      const m = p.name.match(DIRECTIVE_ATTR)
      return !(m && p.name.startsWith('s-') && names.includes(m[1]))
    }
    const d = p as DirectiveNode
    if (names.includes(d.name)) return false
    if (names.includes('key') && d.name === 'bind' && d.arg?.type === NodeTypes.SIMPLE_EXPRESSION && d.arg.content === 'key') return false
    return true
  })
  return { ...node, props } as ElementNode
}

function isDynamicElement(node: ElementNode): boolean {
  return node.tagType === ElementTypes.COMPONENT || node.tagType === ElementTypes.SLOT || node.tag === "template"
}

function structural(node: ElementNode): boolean {
  return !!(getDir(node, 'if') || getDir(node, 'for') || getDir(node, 'else-if') || getDir(node, 'else'))
}

function contentOf(node: TemplateChildNode): string {
  const content = (node as { content: { content?: string } }).content
  return content.content ?? ''
}

/** Drop comments and leading/trailing whitespace-only text. */
function trimNodes(nodes: TemplateChildNode[]): TemplateChildNode[] {
  const out = nodes.filter((n) => n.type !== NodeTypes.COMMENT)
  const blank = (n: TemplateChildNode | undefined) => n?.type === NodeTypes.TEXT && !n.content.trim()
  while (blank(out[0])) out.shift()
  while (blank(out[out.length - 1])) out.pop()
  return out
}

function escapeText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeAttr(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
}
