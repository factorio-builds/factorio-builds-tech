import { serverRuntimeConfig } from "../server-config"

const secrets = [
  ["clientId", "CLIENT_ID"],
  ["clientSecret", "CLIENT_SECRET"],
  ["cookieSecret", "COOKIE_SECRET"],
] as const

describe("serverRuntimeConfig", () => {
  afterEach(() => vi.unstubAllEnvs())

  it.each(secrets)("reads %s from %s", (key, name) => {
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv(name, "from-env")

    expect(serverRuntimeConfig[key]).toBe("from-env")
  })

  it.each(secrets)("has no default for %s in production", (key, name) => {
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv(name, "")

    expect(() => serverRuntimeConfig[key]).toThrow(`${name} must be set`)
  })

  it.each(secrets)("has a default for %s in development", (key, name) => {
    vi.stubEnv("NODE_ENV", "development")
    vi.stubEnv(name, "")

    expect(serverRuntimeConfig[key]).toBeTruthy()
  })
})
