// The desktop app's Content-Security-Policy, set on its page in production.
// connect-src lets the page reach the Hub and what it fetches over https (and a
// local server, Ollama's), and read an export's data: and blob: addresses (PNG
// and SVG export fetch them); the AI providers are reached from the main process
// (http.ts). Without connect-src, default-src 'self' refused every request (#398).
export const DESKTOP_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self' data: blob: https: http://localhost:* http://127.0.0.1:*",
].join('; ')
