/**
 * `<style scoped>` support.
 *
 * Every native element in a component with scoped styles gets a
 * `data-s-<hash>` attribute, and every selector in its scoped CSS is
 * narrowed to elements with that attribute:
 *
 *   .title { }               ->  .title[data-s-1a2b3c] { }
 *   ul li > a:hover { }      ->  ul li > a[data-s-1a2b3c]:hover { }
 *   .box :deep(.child) { }   ->  .box[data-s-1a2b3c] .child { }
 *   p::first-line { }        ->  p[data-s-1a2b3c]::first-line { }
 */
import postcss, { type Rule, type AtRule } from 'postcss'
import selectorParser from 'postcss-selector-parser'

/** Attribute name for a component's scope. */
export function scopeAttribute(id: string): string {
  return `data-s-${id}`
}

/** Short stable hash of a string (the file path). */
export function hashId(input: string): string {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36).slice(0, 7)
}

/** Rewrite CSS so it only applies inside the component with scope `id`. */
export function compileScopedStyle(css: string, id: string): string {
  const attr = scopeAttribute(id)
  const root = postcss.parse(css)

  root.walkRules((rule: Rule) => {
    // Nested rules are relative to an already-scoped parent rule.
    if (rule.parent?.type === 'rule') return
    // @keyframes steps (from, to, 50%) are not selectors.
    const parent = rule.parent as AtRule | undefined
    if (parent?.type === 'atrule' && /keyframes$/i.test(parent.name)) return
    rule.selector = scopeSelector(rule.selector, attr)
  })
  return root.toString()
}

function scopeSelector(selector: string, attr: string): string {
  return selectorParser((selectors) => {
    selectors.each((sel) => {
      const scope = () => selectorParser.attribute({ attribute: attr, value: undefined, raws: {} } as never)
      // `target`: last simple selector (not a pseudo) of the current compound;
      // `start`: first node of the current compound.
      let target: selectorParser.Node | null = null
      let start: selectorParser.Node | null = null
      let scoped: { target: selectorParser.Node | null; start: selectorParser.Node | null } | null = null
      let deepAt: selectorParser.Node | null = null

      for (const node of [...sel.nodes]) {
        if (node.type === 'pseudo' && node.value === ':deep') {
          deepAt = node
          break
        }
        if (node.type === 'combinator') {
          scoped = { target, start }
          target = null
          start = null
          continue
        }
        start ??= node
        if (node.type !== 'pseudo') target = node
      }
      if (!deepAt) scoped = { target, start }

      if (deepAt) {
        // `.a :deep(.b)` → `.a[attr] .b`; a leading `:deep(.b)` → `[attr] .b`.
        const inner = (deepAt as selectorParser.Pseudo).nodes[0]
        const replacement = inner ? inner.nodes.map((n) => n.clone()) : []
        if (!scoped || (!scoped.target && !scoped.start)) {
          sel.insertBefore(deepAt, scope())
          sel.insertBefore(deepAt, selectorParser.combinator({ value: ' ' }))
        }
        deepAt.replaceWith(...replacement)
      }

      if (scoped?.target) sel.insertAfter(scoped.target, scope())
      else if (scoped?.start) sel.insertBefore(scoped.start, scope())
    })
  }).processSync(selector)
}
