// Public config, read from process.env on the server. The server embeds the
// result in the page (see publicConfigScript in routes/__root.tsx) and the
// client reads it from there, so one build works for any environment.

const defaults = {
  webUrl: "http://localhost:3000",
  apiUrl: "https://api.local.factorio.tech",
  identityUrl: "https://identity.local.factorio.tech",
  cdnUrl: "https://api.local.factorio.tech/assets",
  enableApplicationInsights: "false",
  instrumentationKey: "",
}

export type PublicRuntimeConfig = typeof defaults

declare global {
  // eslint-disable-next-line no-var
  var __PUBLIC_CONFIG__: PublicRuntimeConfig | undefined
}

function readConfig(): PublicRuntimeConfig {
  if (globalThis.__PUBLIC_CONFIG__) return globalThis.__PUBLIC_CONFIG__

  const env = typeof process !== "undefined" ? (process.env ?? {}) : {}
  return {
    webUrl: env.WEB_URL ?? defaults.webUrl,
    apiUrl: env.API_URL ?? defaults.apiUrl,
    identityUrl: env.IDENTITY_URL ?? defaults.identityUrl,
    cdnUrl: env.CDN_URL ?? defaults.cdnUrl,
    enableApplicationInsights:
      env.ENABLE_APPLICATION_INSIGHTS ?? defaults.enableApplicationInsights,
    instrumentationKey: env.INSTRUMENTATION_KEY ?? defaults.instrumentationKey,
  }
}

export const publicRuntimeConfig = readConfig()

export function publicConfigScript(config = publicRuntimeConfig): string {
  // "<" is escaped so a value can't close the script element
  const json = JSON.stringify(config).replace(/</g, "\\u003c")
  return `globalThis.__PUBLIC_CONFIG__=${json}`
}

export default function getConfig() {
  return { publicRuntimeConfig }
}
