/// <reference types="vite/client" />

/**
 * The build-time configuration this app reads.
 *
 * Declared rather than left to Vite's permissive index signature, so a typo in
 * a variable name is a compile error instead of a silently undefined value that
 * quietly falls back to same-origin in production.
 */
interface ImportMetaEnv {
  /**
   * Absolute origin of the API, e.g. `https://api.hospital.example`.
   * Empty or unset means same origin, which is how the nginx setup runs.
   */
  readonly VITE_API_BASE_URL?: string
  /**
   * Absolute websocket origin, e.g. `wss://api.hospital.example`.
   * Empty or unset derives it from the page's own origin.
   */
  readonly VITE_WS_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
