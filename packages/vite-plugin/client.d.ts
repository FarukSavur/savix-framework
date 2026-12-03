/**
 * Type support for `.savix` imports. Add to your tsconfig:
 *
 *   "compilerOptions": { "types": ["@savix/vite-plugin/client"] }
 */
declare module '*.savix' {
  const component: (props?: any) => any
  export default component
}
