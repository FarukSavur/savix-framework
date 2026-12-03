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
import { compile, type StyleBlock } from '@savix/compiler'
import { transformWithEsbuild, type Plugin } from 'vite'

export interface SavixPluginOptions {
  /** Files to compile. Default: every `.savix` file. */
  include?: RegExp
  /** Module the generated code imports helpers from. Default `@savix/runtime`. */
  runtimeModule?: string
}

const STYLE_QUERY = '?savix&type=style'

export default function savix(options: SavixPluginOptions = {}): Plugin {
  const include = options.include ?? /\.savix$/
  /** Styles of each compiled file, served as virtual CSS modules. */
  const styles = new Map<string, StyleBlock[]>()

  return {
    name: 'savix',
    enforce: 'pre',

    resolveId(id) {
      // Style requests are produced by this plugin; keep them as-is.
      if (id.includes(STYLE_QUERY)) return id
    },

    load(id) {
      if (!id.includes(STYLE_QUERY)) return
      const [file, query] = id.split('?')
      const index = Number(new URLSearchParams(query).get('index'))
      const block = styles.get(file)?.[index]
      if (!block) return ''
      return block.content
    },

    async transform(source, id) {
      const [file] = id.split('?')
      if (!include.test(file) || id.includes(STYLE_QUERY)) return

      let result
      try {
        result = compile(source, { filename: file, runtimeModule: options.runtimeModule })
      } catch (e) {
        this.error((e as Error).message)
      }

      styles.set(file, result.styles)
      for (const style of result.styles) {
        if (style.scoped) this.warn(`${file}: <style scoped> is not supported yet; the styles are global`)
      }
      const styleImports = result.styles
        .map((style, i) => `import ${JSON.stringify(`${file}${STYLE_QUERY}&index=${i}&lang.${style.lang ?? 'css'}`)}`)
        .join('\n')

      let code = result.code
      if (result.lang === 'ts') {
        code = (await transformWithEsbuild(code, file + '.ts', { loader: 'ts', sourcemap: false })).code
      }
      return { code: styleImports ? `${styleImports}\n${code}` : code, map: null }
    },

    handleHotUpdate(ctx) {
      // Without component-level HMR yet, reload the page for .savix changes.
      if (include.test(ctx.file)) {
        ctx.server.ws.send({ type: 'full-reload' })
        return []
      }
    },
  }
}
