/**
 * @savix/vite-plugin — compile `.savix` single-file components in Vite.
 *
 * ```ts
 * // vite.config.ts
 * import { defineConfig } from 'vite'
 * import savix from '@savix/vite-plugin'
 *
 * export default defineConfig({ plugins: [savix()] })
 * ```
 */
import { readFileSync } from 'node:fs'
import { compile } from '@savix/compiler'
import { transformWithEsbuild, type Plugin } from 'vite'

export interface SavixPluginOptions {
  /** Files to compile. Default: every `.savix` file. */
  include?: RegExp
  /** Module the generated code imports helpers from. Default `@savix/runtime`. */
  runtimeModule?: string
  /** Hot-replace components in dev instead of reloading the page. Default true. */
  hmr?: boolean
}

const STYLE_QUERY = '?savix&type=style'

export default function savix(options: SavixPluginOptions = {}): Plugin {
  const include = options.include ?? /\.savix$/
  const runtime = options.runtimeModule ?? '@savix/runtime'
  let serve = false

  return {
    name: 'savix',
    enforce: 'pre',

    configResolved(config) {
      serve = config.command === 'serve'
    },

    resolveId(id) {
      // Style requests are produced by this plugin; keep them as-is.
      if (id.includes(STYLE_QUERY)) return id
    },

    load(id) {
      if (!id.includes(STYLE_QUERY)) return
      const [file, query] = id.split('?')
      const index = Number(new URLSearchParams(query).get('index'))
      // Compile from disk so the CSS is fresh even if this loads before the component.
      const { styles } = compile(readFileSync(file, 'utf8'), { filename: file, runtimeModule: runtime })
      return styles[index]?.content ?? ''
    },

    async transform(source, id, transformOptions) {
      const ssr = !!transformOptions?.ssr
      const [file] = id.split('?')
      if (!include.test(file) || id.includes(STYLE_QUERY)) return

      let result
      try {
        result = compile(source, { filename: file, runtimeModule: options.runtimeModule })
      } catch (e) {
        this.error((e as Error).message)
      }

      for (const warning of result.warnings) this.warn(`${file}: ${warning}`)
      const styleImports = result.styles
        .map((style, i) => `import ${JSON.stringify(`${file}${STYLE_QUERY}&index=${i}&lang.${style.lang ?? 'css'}`)}`)
        .join('\n')

      let code = result.code
      const hmr = serve && options.hmr !== false && !ssr
      if (hmr) {
        // Stable default export across edits; the new module swaps the implementation.
        code = code.replace(/^export default function (\w+)\(/m, (_, name) => `function ${name}(`)
        const name = /^function (\w+)\(__props/m.exec(code)?.[1]
        if (name) {
          code +=
            `\nimport { hot as __savix_hot } from ${JSON.stringify(runtime)}\n` +
            `export default __savix_hot(${JSON.stringify(file)}, ${name})\n` +
            `if (import.meta.hot) import.meta.hot.accept()\n`
        }
      }
      if (result.lang === 'ts') {
        code = (await transformWithEsbuild(code, file + '.ts', { loader: 'ts', sourcemap: false })).code
      }
      return { code: styleImports ? `${styleImports}\n${code}` : code, map: null }
    },

    handleHotUpdate(ctx) {
      if (!include.test(ctx.file) || options.hmr !== false) return
      ctx.server.ws.send({ type: 'full-reload' })
      return []
    },
  }
}
