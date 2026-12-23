// src/serve.ts for scripts that Node runs as they are: loaded through tsx,
// as vite.cjs loads the plugin.
import { tsImport } from 'tsx/esm/api'

export const { serveHub } = await tsImport('./src/serve.ts', import.meta.url)
