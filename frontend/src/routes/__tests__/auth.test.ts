// @vitest-environment node
import { http, HttpResponse } from "msw"
import { server } from "../../test/server"
import { publicRuntimeConfig } from "../../utils/config"
import { serverRuntimeConfig } from "../../utils/server-config"
import { signCookie } from "../../utils/signed-cookie"
import { Route } from "../api/auth.$"

const issuer = publicRuntimeConfig.identityUrl

function call(
  action: string,
  cookies: Record<string, string> = {},
  origin = publicRuntimeConfig.webUrl
) {
  const [name] = action.split("?")
  const { GET } = (
    Route.options as unknown as {
      server: {
        handlers: {
          GET: (ctx: {
            request: Request
            params: { _splat: string }
          }) => Promise<Response>
        }
      }
    }
  ).server.handlers

  return GET({
    params: { _splat: name },
    request: new Request(`${origin}/api/auth/${action}`, {
      headers: {
        cookie: Object.entries(cookies)
          .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
          .join("; "),
      },
    }),
  })
}

function setCookies(response: Response) {
  return Object.fromEntries(
    response.headers.getSetCookie().map((header) => {
      const [pair, ...attributes] = header.split("; ")
      const [name, value] = pair.split("=")
      return [name, { value: decodeURIComponent(value), attributes }]
    })
  )
}

function idToken(claims: object = {}) {
  const now = Math.floor(Date.now() / 1000)
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString("base64url")
  const payload = {
    iss: issuer,
    aud: serverRuntimeConfig.clientId,
    sub: "1",
    iat: now,
    exp: now + 300,
    ...claims,
  }
  return `${part({ alg: "RS256" })}.${part(payload)}.c2lnbmF0dXJl`
}

const session = (changes: object = {}) =>
  signCookie(
    {
      access_token: "access",
      user: { sub: "1", username: "alice" },
      expires_at: Math.floor(Date.now() / 1000) + 300,
      ...changes,
    },
    serverRuntimeConfig.cookieSecret
  )

beforeEach(() => {
  server.use(
    http.get(`${issuer}/.well-known/openid-configuration`, () =>
      HttpResponse.json({
        issuer,
        authorization_endpoint: `${issuer}/connect/authorize`,
        token_endpoint: `${issuer}/connect/token`,
        end_session_endpoint: `${issuer}/connect/endsession`,
        jwks_uri: `${issuer}/jwks`,
      })
    )
  )
})

describe("login", () => {
  // Must run first, since a successful discovery is cached.
  it("works once the identity server is up", async () => {
    server.use(
      http.get(
        `${issuer}/.well-known/openid-configuration`,
        () => new HttpResponse(null, { status: 503 }),
        { once: true }
      )
    )

    await expect(call("login")).rejects.toThrow()
    expect((await call("login")).status).toBe(302)
  })

  it("redirects to the identity server with PKCE and a state", async () => {
    const response = await call("login")

    const location = new URL(response.headers.get("location")!)
    expect(response.status).toBe(302)
    expect(location.origin + location.pathname).toBe(
      `${issuer}/connect/authorize`
    )
    expect(Object.fromEntries(location.searchParams)).toMatchObject({
      client_id: serverRuntimeConfig.clientId,
      response_type: "code",
      redirect_uri: `${publicRuntimeConfig.webUrl}/api/auth/callback`,
      // the scopes that the identity server knows, it rejects others
      scope: "openid profile email",
      code_challenge: expect.any(String),
      code_challenge_method: "S256",
      state: expect.any(String),
    })
    expect(setCookies(response).auth_tx.attributes).toContain("HttpOnly")
  })

  it.each([
    ["https://builds.test", true],
    ["http://localhost:3000", false],
  ])("sets cookies for %s with Secure: %s", async (url, isSecure) => {
    const { webUrl } = publicRuntimeConfig
    publicRuntimeConfig.webUrl = url
    try {
      const { attributes } = setCookies(await call("login")).auth_tx
      expect(attributes.includes("Secure")).toBe(isSecure)
    } finally {
      publicRuntimeConfig.webUrl = webUrl
    }
  })
})

describe("callback", () => {
  async function login() {
    const response = await call("login")
    const location = new URL(response.headers.get("location")!)
    return {
      tx: setCookies(response).auth_tx.value,
      state: location.searchParams.get("state")!,
    }
  }

  it("exchanges the code and starts a session", async () => {
    let form = new URLSearchParams()
    server.use(
      http.post(`${issuer}/connect/token`, async ({ request }) => {
        form = new URLSearchParams(await request.text())
        return HttpResponse.json({
          access_token: "access",
          token_type: "Bearer",
          expires_in: 300,
          id_token: idToken({ preferred_username: "alice" }),
        })
      })
    )
    const { tx, state } = await login()

    const response = await call(`callback?code=abc&state=${state}`, {
      auth_tx: tx,
    })

    expect(response.status).toBe(302)
    expect(response.headers.get("location")).toBe(publicRuntimeConfig.webUrl)
    expect(form.get("code")).toBe("abc")
    expect(form.get("code_verifier")).toBeTruthy()

    const cookies = setCookies(response)
    expect(cookies.auth_tx.attributes).toContain("Max-Age=0")
    expect(cookies.factorio_session.attributes).toEqual(
      expect.arrayContaining(["HttpOnly", "SameSite=Lax", "Max-Age=300"])
    )

    const me = await call("me", {
      factorio_session: cookies.factorio_session.value,
    })
    expect(await me.json()).toEqual({
      user: { sub: "1", username: "alice" },
      accessToken: "access",
    })
  })

  it("keeps the session cookie below the limit of 4 KB for long names", async () => {
    const name = "Ж".repeat(100)
    server.use(
      http.post(`${issuer}/connect/token`, () =>
        HttpResponse.json({
          // LoginTests.cs checks that the real one isn't longer
          access_token: "a".repeat(1500),
          token_type: "Bearer",
          id_token: idToken({ username: "u".repeat(100), name }),
          refresh_token: "r".repeat(2000),
        })
      )
    )
    const { tx, state } = await login()

    const response = await call(`callback?code=abc&state=${state}`, {
      auth_tx: tx,
    })

    const header = response.headers
      .getSetCookie()
      .find((cookie) => cookie.startsWith("factorio_session="))!
    expect(header.length).toBeLessThan(4096)
  })

  it("sends the public redirect URI behind a proxy", async () => {
    let redirectUri: string | null = null
    server.use(
      http.post(`${issuer}/connect/token`, async ({ request }) => {
        redirectUri = new URLSearchParams(await request.text()).get(
          "redirect_uri"
        )
        return HttpResponse.json({
          access_token: "access",
          token_type: "Bearer",
          id_token: idToken(),
        })
      })
    )
    const { tx, state } = await login()

    await call(
      `callback?code=abc&state=${state}`,
      { auth_tx: tx },
      "http://web:3000"
    )

    expect(redirectUri).toBe(`${publicRuntimeConfig.webUrl}/api/auth/callback`)
  })

  it("rejects another state", async () => {
    const { tx } = await login()

    await expect(
      call("callback?code=abc&state=other", { auth_tx: tx })
    ).rejects.toThrow("invalid response encountered")
  })

  it("rejects a missing or forged transaction cookie", async () => {
    const forged = await signCookie({ state: "s", code_verifier: "v" }, "guess")

    expect((await call("callback?code=abc&state=s")).status).toBe(400)
    expect(
      (await call("callback?code=abc&state=s", { auth_tx: forged })).status
    ).toBe(400)
  })

  it("fails when the identity server sends no id token", async () => {
    server.use(
      http.post(`${issuer}/connect/token`, () =>
        HttpResponse.json({ access_token: "access", token_type: "Bearer" })
      )
    )
    const { tx, state } = await login()

    const response = await call(`callback?code=abc&state=${state}`, {
      auth_tx: tx,
    })

    expect(response.status).toBe(502)
  })
})

describe("me", () => {
  it.each([
    ["no session", async () => undefined],
    ["an expired session", () => session({ expires_at: 1 })],
    ["a session from before it had a user", () => session({ user: undefined })],
    ["a forged session", () => signCookie({ access_token: "x" }, "guess")],
  ])("is a 401 for %s", async (_, create) => {
    const cookie = await create()

    const response = await call(
      "me",
      cookie ? { factorio_session: cookie } : {}
    )

    expect(response.status).toBe(401)
    expect(await response.json()).toBeNull()
  })
})

describe("logout", () => {
  it("clears the session and logs out of the identity server", async () => {
    const response = await call("logout", { factorio_session: await session() })

    const location = new URL(response.headers.get("location")!)
    expect(location.pathname).toBe("/connect/endsession")
    expect(Object.fromEntries(location.searchParams)).toEqual({
      client_id: serverRuntimeConfig.clientId,
      post_logout_redirect_uri: publicRuntimeConfig.webUrl,
    })
    expect(setCookies(response).factorio_session).toMatchObject({
      value: "",
      attributes: expect.arrayContaining(["Max-Age=0"]),
    })
  })

  it("works without a session", async () => {
    const response = await call("logout")

    expect(response.status).toBe(302)
  })
})

it("answers 404 for another action", async () => {
  expect((await call("other")).status).toBe(404)
})
