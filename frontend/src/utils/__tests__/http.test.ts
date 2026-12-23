import { http, HttpError } from "../http"

const respond = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })

describe("http", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("repeats the key for arrays, which is the format ASP.NET binds", async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond({}))
    vi.stubGlobal("fetch", fetchMock)

    await http.get("/builds", {
      params: { q: undefined, tags: ["/belt/balancer", "/power/solar"] },
    })

    const url = new URL(fetchMock.mock.calls[0][0])
    expect(url.pathname).toEqual("/builds")
    expect(url.searchParams.getAll("tags")).toEqual([
      "/belt/balancer",
      "/power/solar",
    ])
    expect(url.searchParams.has("q")).toEqual(false)
  })

  it("throws the problem details of a failed request", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respond({ title: "No" }, 400)))

    const error = await http.get("/builds").catch((err) => err)

    expect(error).toBeInstanceOf(HttpError)
    expect(error.response).toEqual({ status: 400, data: { title: "No" } })
  })
})
