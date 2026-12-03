/**
 * Template expression rewriting.
 *
 * Templates read like Vue: `{{ count }}` instead of `{{ count() }}`. This
 * module rewrites expressions so they work with signals:
 *
 *   count             -> count()                (signal binding, read)
 *   count.set(1)      -> count.set(1)           (signal method, untouched)
 *   count = 5         -> count.set(5)
 *   count += 2        -> count.update(_v => _v + (2))
 *   count++           -> count.update(_v => _v + 1)
 *   item.name         -> item().name            (s-for item)
 *   total             -> _u(total)              (unknown kind: unwrap at runtime)
 *   title             -> __props.title          (bare prop name)
 *   { count }         -> { count: count() }
 */
import { parse, parseExpression } from '@babel/parser'
import type { Node, Identifier } from '@babel/types'
import MagicString from 'magic-string'

/**
 * How a name visible in the template behaves.
 * - `signal`: known signal/computed; read by calling it.
 * - `maybe`: may or may not be a signal (imports, other values); read via `_u()`.
 * - `plain`: functions, classes, components, `props`; never unwrapped.
 * - `prop`: a bare prop name; read as `__props.name`.
 * - `raw`: a local that must be left alone (e.g. s-for item inside `:key`).
 * - `access:<expr>`: replaced by `<expr>` (destructured slot props read lazily).
 */
export type BindingKind = 'signal' | 'maybe' | 'plain' | 'prop' | 'raw' | `access:${string}`

export type Scope = ReadonlyMap<string, BindingKind>

const SIGNAL_METHODS = new Set(['set', 'update', 'peek'])

export interface RewriteResult {
  code: string
  /** True if the `_u` helper is used. */
  usesUnwrap: boolean
}

/** Rewrite a single expression. Throws with a readable message on syntax errors. */
export function rewriteExpression(source: string, scope: Scope): RewriteResult {
  let ast: Node
  try {
    ast = parseExpression(source, { plugins: ['typescript'] })
  } catch (e) {
    throw new Error(`[savix] Invalid expression "${source}": ${(e as Error).message}`)
  }
  return rewrite(source, ast, scope)
}

/** Rewrite one or more statements (inline event handlers like `a++; b()`). */
export function rewriteStatements(source: string, scope: Scope): RewriteResult {
  let ast: Node
  try {
    ast = parse(source, { plugins: ['typescript'], allowReturnOutsideFunction: true }).program
  } catch (e) {
    throw new Error(`[savix] Invalid statement "${source}": ${(e as Error).message}`)
  }
  return rewrite(source, ast, scope)
}

/** Parse an expression and report its top-level node type (or null if it is not one expression). */
export function expressionType(source: string): string | null {
  try {
    return parseExpression(source, { plugins: ['typescript'] }).type
  } catch {
    return null
  }
}

function rewrite(source: string, ast: Node, scope: Scope): RewriteResult {
  const s = new MagicString(source)
  let usesUnwrap = false

  const locals = new Set<string>()
  collectLocals(ast, locals)

  const kindOf = (name: string): BindingKind | undefined => (locals.has(name) ? undefined : scope.get(name))

  const visit = (node: Node, parent: Node | null, key: string | null): void => {
    switch (node.type) {
      case 'Identifier': {
        if (parent && !isReference(node, parent, key)) return
        const kind = kindOf(node.name)
        if (!kind) return
        const shorthand = parent?.type === 'ObjectProperty' && parent.shorthand && key === 'value'
        const read = readIdentifier(node, parent, key, kind)
        if (read === null) {
          if (shorthand) s.prependRight(node.start!, `${node.name}: `)
          return
        }
        if (read.uses) usesUnwrap = true
        if (read.replace !== undefined) {
          s.overwrite(node.start!, node.end!, (shorthand ? `${node.name}: ` : '') + read.replace)
          return
        }
        s.prependRight(node.start!, (shorthand ? `${node.name}: ` : '') + read.prefix)
        s.appendLeft(node.end!, read.suffix)
        return
      }
      case 'AssignmentExpression': {
        const left = node.left
        if (left.type === 'Identifier' && kindOf(left.name) === 'signal') {
          visit(node.right, node, 'right')
          if (node.operator === '=') {
            s.overwrite(left.end!, node.right.start!, '.set(')
          } else {
            const op = node.operator.slice(0, -1)
            s.overwrite(left.start!, node.right.start!, `${left.name}.update(_v => _v ${op} (`)
            s.appendLeft(node.right.end!, ')')
          }
          s.appendLeft(node.right.end!, ')')
          return
        }
        break
      }
      case 'UpdateExpression': {
        const arg = node.argument
        if (arg.type === 'Identifier' && kindOf(arg.name) === 'signal') {
          const op = node.operator === '++' ? '+' : '-'
          s.overwrite(node.start!, node.end!, `${arg.name}.update(_v => _v ${op} 1)`)
          return
        }
        break
      }
    }
    for (const [childKey, child] of children(node)) {
      if (Array.isArray(child)) {
        for (const c of child) if (c) visit(c, node, childKey)
      } else {
        visit(child, node, childKey)
      }
    }
  }

  visit(ast, null, null)
  return { code: s.toString(), usesUnwrap }
}

interface Read {
  prefix: string
  suffix: string
  uses: boolean
  /** Replace the identifier with this expression instead of wrapping it. */
  replace?: string
}

function readIdentifier(node: Identifier, parent: Node | null, key: string | null, kind: BindingKind): Read | null {
  const isCallee = (parent?.type === 'CallExpression' || parent?.type === 'OptionalCallExpression') && key === 'callee'
  const isMemberObject =
    (parent?.type === 'MemberExpression' || parent?.type === 'OptionalMemberExpression') && key === 'object'

  switch (kind) {
    case 'signal': {
      if (isCallee) return null
      if (isMemberObject && !(parent as any).computed && SIGNAL_METHODS.has((parent as any).property.name)) return null
      return { prefix: '', suffix: '()', uses: false }
    }
    case 'maybe':
      if (isCallee || isMemberObject) return null
      return { prefix: '_u(', suffix: ')', uses: true }
    case 'prop':
      return { prefix: '__props.', suffix: '', uses: false }
    case 'plain':
    case 'raw':
      return null
    default:
      // access:<expr> — replace the name entirely.
      return { prefix: '', suffix: '', uses: false, replace: kind.slice('access:'.length) }
  }
}

/** Child AST nodes, skipping TypeScript type annotations. */
export function* children(node: Node): Generator<[string, Node | (Node | null)[]]> {
  if (node.type.startsWith('TS')) {
    // Keep the expression of `x as T`, `x!`, `x satisfies T`; skip types.
    const expr = (node as any).expression
    if (expr && typeof expr.type === 'string') yield ['expression', expr]
    return
  }
  for (const key of Object.keys(node)) {
    if (key === 'typeAnnotation' || key === 'typeParameters' || key === 'returnType' || key === 'typeArguments') continue
    if (key === 'loc' || key === 'start' || key === 'end' || key === 'extra' || key.endsWith('Comments')) continue
    const value = (node as any)[key]
    if (Array.isArray(value)) {
      if (value.length && value.some((v) => v && typeof v.type === 'string')) yield [key, value]
    } else if (value && typeof value.type === 'string') {
      yield [key, value]
    }
  }
}

/** Is this identifier a variable reference (not a property name or declaration)? */
function isReference(node: Identifier, parent: Node, key: string | null): boolean {
  switch (parent.type) {
    case 'MemberExpression':
    case 'OptionalMemberExpression':
      return key === 'object' || parent.computed
    case 'ObjectProperty':
      if (key === 'key') return parent.computed
      return true
    case 'ObjectMethod':
    case 'ClassMethod':
    case 'ClassProperty':
      return key !== 'key' || parent.computed
    case 'VariableDeclarator':
      return key === 'init'
    case 'ArrowFunctionExpression':
    case 'FunctionExpression':
    case 'FunctionDeclaration':
      return key === 'body'
    case 'LabeledStatement':
    case 'BreakStatement':
    case 'ContinueStatement':
      return false
    case 'CatchClause':
      return key !== 'param'
    case 'AssignmentPattern':
      return key === 'right'
    case 'RestElement':
    case 'ArrayPattern':
    case 'ObjectPattern':
      return false
    case 'MetaProperty':
      return false
    default:
      return true
  }
}

/** Names declared inside the expression (function params, `const` in handlers, catch params). */
function collectLocals(node: Node, out: Set<string>): void {
  const addPattern = (p: Node | null | undefined): void => {
    if (!p) return
    switch (p.type) {
      case 'Identifier':
        out.add(p.name)
        break
      case 'ObjectPattern':
        for (const prop of p.properties) addPattern(prop.type === 'RestElement' ? prop.argument : (prop.value as Node))
        break
      case 'ArrayPattern':
        for (const el of p.elements) addPattern(el as Node)
        break
      case 'RestElement':
        addPattern(p.argument)
        break
      case 'AssignmentPattern':
        addPattern(p.left)
        break
    }
  }
  const walk = (n: Node): void => {
    if (n.type === 'ArrowFunctionExpression' || n.type === 'FunctionExpression' || n.type === 'FunctionDeclaration') {
      for (const p of n.params) addPattern(p as Node)
      if (n.type !== 'ArrowFunctionExpression' && n.id) out.add(n.id.name)
    } else if (n.type === 'VariableDeclarator') {
      addPattern(n.id)
    } else if (n.type === 'CatchClause') {
      addPattern(n.param)
    }
    for (const [, child] of children(n)) {
      if (Array.isArray(child)) {
        for (const c of child) if (c) walk(c)
      } else walk(child)
    }
  }
  walk(node)
}
