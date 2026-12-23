import { fetchCurrentUser } from "../auth"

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
