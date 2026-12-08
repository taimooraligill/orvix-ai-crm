/**
 * The one build flag this package reads (`import.meta.env.DEV`: the development-only glow-budget
 * warning). Declared exactly as `vite/client` does, so the two merge where both are present.
 */
interface ImportMetaEnv {
  DEV: boolean;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
