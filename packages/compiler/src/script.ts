/**
 * `<script setup>` analysis.
 *
 * - Moves `import` declarations to module scope.
 * - Classifies top-level bindings so the template knows which names are
 *   signals (`signal(...)`, `computed(...)`), which are plain functions, and
 *   which might be signals (everything else).
 * - Expands the `defineProps()` and `defineEmits()` macros.
 */
import { parse } from '@babel/parser'
import type { Node, Statement, CallExpression, TSType, ObjectExpression } from '@babel/types'
import MagicString from 'magic-string'
import type { BindingKind } from './expression.js'

export interface ScriptResult {
  /** Import declarations, to place at module scope. */
  imports: string
  /** The setup body, to place inside the component function. */
  body: string
  /** Template-visible names and how to read them. */
  bindings: Map<string, BindingKind>
  /** Prop names declared with defineProps (usable bare in the template). */
  propNames: string[]
  /** True if defineEmits was used (the compiler emits the `__emit` helper). */
  usesEmit: boolean
}

/** Functions whose result is a signal. */
const SIGNAL_FACTORIES = new Set(['signal', 'computed'])

export function analyzeScript(source: string): ScriptResult {
  const ast = parse(source, { sourceType: 'module', plugins: ['typescript'] }).program
  const s = new MagicString(source)
  const bindings = new Map<string, BindingKind>()
  const imports: string[] = []
  const propNames: string[] = []
  let usesEmit = false

  // Local names of signal factories, including aliases: import { signal as sig }
  const factories = new Set<string>()

  for (const stmt of ast.body) {
    if (stmt.type === 'ImportDeclaration') {
      imports.push(source.slice(stmt.start!, stmt.end!))
      s.remove(stmt.start!, stmt.end!)
      if (stmt.importKind === 'type') continue
      const fromSavix = stmt.source.value.startsWith('@savix/')
      for (const spec of stmt.specifiers) {
        if ((spec as any).importKind === 'type') continue
        const local = spec.local.name
        const imported = spec.type === 'ImportSpecifier' ? nameOf(spec.imported) : 'default'
        if (fromSavix && SIGNAL_FACTORIES.has(imported)) {
          factories.add(local)
          bindings.set(local, 'plain')
        } else if (spec.type === 'ImportDefaultSpecifier' && /^[A-Z]/.test(local)) {
          bindings.set(local, 'plain') // most likely a component
        } else {
          bindings.set(local, 'maybe')
        }
      }
    }
  }
  if (factories.size === 0) for (const f of SIGNAL_FACTORIES) factories.add(f)

  for (const stmt of ast.body) {
    if (stmt.type === 'ImportDeclaration') continue
    collectDeclaration(stmt, bindings, factories)
    // Macros
    walkCalls(stmt, (call) => {
      const name = call.callee.type === 'Identifier' ? call.callee.name : null
      if (name === 'defineProps') {
        propNames.push(...propsFromCall(call))
        s.overwrite(call.start!, call.end!, '__props')
      } else if (name === 'defineEmits') {
        usesEmit = true
        s.overwrite(call.start!, call.end!, '__emit')
      }
    })
  }

  for (const name of propNames) if (!bindings.has(name)) bindings.set(name, 'prop')

  return { imports: imports.join('\n'), body: s.toString().trim(), bindings, propNames, usesEmit }
}

function nameOf(node: Node): string {
  return node.type === 'Identifier' ? node.name : node.type === 'StringLiteral' ? node.value : ''
}

function collectDeclaration(stmt: Statement, bindings: Map<string, BindingKind>, factories: Set<string>): void {
  const target = stmt.type === 'ExportNamedDeclaration' && stmt.declaration ? stmt.declaration : stmt
  switch (target.type) {
    case 'VariableDeclaration':
      for (const decl of target.declarations) {
        if (decl.id.type === 'Identifier') {
          bindings.set(decl.id.name, kindOfInit(decl.init, factories, target.kind === 'const'))
        } else {
          for (const name of patternNames(decl.id)) bindings.set(name, 'maybe')
        }
      }
      break
    case 'FunctionDeclaration':
    case 'ClassDeclaration':
      if (target.id) bindings.set(target.id.name, 'plain')
      break
    case 'TSEnumDeclaration':
      bindings.set(target.id.name, 'plain')
      break
  }
}

function kindOfInit(init: Node | null | undefined, factories: Set<string>, isConst: boolean): BindingKind {
  if (!init) return 'maybe'
  let expr: Node = init
  while (expr.type === 'TSAsExpression' || expr.type === 'TSNonNullExpression' || expr.type === 'TSSatisfiesExpression') {
    expr = expr.expression
  }
  if (expr.type === 'CallExpression' && expr.callee.type === 'Identifier') {
    if (factories.has(expr.callee.name) && isConst) return 'signal'
    if (expr.callee.name === 'defineProps' || expr.callee.name === 'defineEmits') return 'plain'
  }
  if (expr.type === 'ArrowFunctionExpression' || expr.type === 'FunctionExpression') return 'plain'
  return 'maybe'
}

function patternNames(node: Node): string[] {
  switch (node.type) {
    case 'Identifier':
      return [node.name]
    case 'ObjectPattern':
      return node.properties.flatMap((p) => patternNames(p.type === 'RestElement' ? p.argument : (p.value as Node)))
    case 'ArrayPattern':
      return node.elements.flatMap((e) => (e ? patternNames(e) : []))
    case 'RestElement':
      return patternNames(node.argument)
    case 'AssignmentPattern':
      return patternNames(node.left)
    default:
      return []
  }
}

function walkCalls(node: Node, fn: (call: CallExpression) => void): void {
  if (node.type === 'CallExpression') fn(node)
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end' || key === 'extra') continue
    const value = (node as any)[key]
    if (Array.isArray(value)) {
      for (const v of value) if (v && typeof v.type === 'string') walkCalls(v, fn)
    } else if (value && typeof value.type === 'string') {
      walkCalls(value, fn)
    }
  }
}

/** Prop names from `defineProps<{ a: string }>()`, `defineProps(['a'])` or `defineProps({ a: String })`. */
function propsFromCall(call: CallExpression): string[] {
  const typeArg = (call as any).typeParameters?.params?.[0] ?? (call as any).typeArguments?.params?.[0]
  if (typeArg) return propsFromType(typeArg)
  const arg = call.arguments[0]
  if (!arg) return []
  if (arg.type === 'ArrayExpression') {
    return arg.elements.flatMap((e) => (e?.type === 'StringLiteral' ? [e.value] : []))
  }
  if (arg.type === 'ObjectExpression') return keysOf(arg)
  return []
}

function propsFromType(type: TSType): string[] {
  if (type.type === 'TSTypeLiteral') {
    return type.members.flatMap((m) => (m.type === 'TSPropertySignature' ? [nameOf(m.key)].filter(Boolean) : []))
  }
  return [] // referenced interfaces are not resolved; use `props.x` in the template
}

function keysOf(obj: ObjectExpression): string[] {
  return obj.properties.flatMap((p) => (p.type === 'ObjectProperty' || p.type === 'ObjectMethod' ? [nameOf(p.key)] : []))
}
