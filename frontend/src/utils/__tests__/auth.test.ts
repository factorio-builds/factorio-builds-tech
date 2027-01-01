import { fetchCurrentUser, fetchNewerToken } from "../auth"

describe("fetchCurrentUser", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("maps the session to a store user", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          user: { sub: "123", username: "fritz" },
          accessToken: "token",
        })
      )
    )

    expect(await fetchCurrentUser()).toEqual({
      id: "123",
      username: "fritz",
      accessToken: "token",
    })
  })

  it("returns null when logged out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json(null, { status: 401 }))
    )

    expect(await fetchCurrentUser()).toEqual(null)
  })
})

describe("fetchNewerToken", () => {
  afterEach(() => vi.unstubAllGlobals())

  const session = (sub: string, accessToken: string) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ user: { sub, username: sub }, accessToken })
      )
    )

  it("has the token of a later login of the same user", async () => {
    session("alice", "old")
    await fetchCurrentUser()
    session("alice", "new")

    expect(await fetchNewerToken("old")).toBe("new")
    expect(await fetchNewerToken("new")).toBeUndefined()
  })

  it("never has the token of somebody else", async () => {
    session("alice", "of alice")
    await fetchCurrentUser()
    session("bob", "of bob")

    expect(await fetchNewerToken("of alice")).toBeUndefined()
  })

  it("has none when nobody is logged in, or without a connection", async () => {
    session("alice", "old")
    await fetchCurrentUser()

    vi.stubGlobal("fetch", async () => Response.json(null, { status: 401 }))
    expect(await fetchNewerToken("old")).toBeUndefined()

    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError()))
    expect(await fetchNewerToken("old")).toBeUndefined()
  })
})
