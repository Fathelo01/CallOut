/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "demo" builds the browser-only sales demo; anything else is the live app. */
  readonly VITE_APP_MODE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
