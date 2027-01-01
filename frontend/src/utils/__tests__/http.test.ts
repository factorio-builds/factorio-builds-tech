// @vitest-environment node
import { delay, http as mock, HttpResponse } from "msw"
import { api, server } from "../../test/server"
import * as auth from "../auth"
import { http, HttpError } from "../http"

describe("http", () => {
  it("sends params as a query string and leaves out empty ones", async () => {
    let search = ""
    server.use(
      mock.get(api("/builds"), ({ request }) => {
        search = new URL(request.url).search
        return HttpResponse.json({ ok: true })
      })
    )

    const res = await http.get("/builds", {
      params: { q: "iron & steel", sort: undefined, page: null },
    })

    expect(res).toEqual({ data: { ok: true }, status: 200 })
    expect(search).toBe("?q=iron+%26+steel")
  })

  it("repeats the name for each value of a list, as the API expects", async () => {
    let tags: string[] = []
    server.use(
      mock.get(api("/builds"), ({ request }) => {
        tags = new URL(request.url).searchParams.getAll("tags")
        return HttpResponse.json({})
      })
    )

    await http.get("/builds", { params: { tags: ["/a/b", "/c/d"] } })

    expect(tags).toEqual(["/a/b", "/c/d"])
  })

  it("gives up on the server when the API never answers", async () => {
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockImplementation(() => AbortSignal.abort(new Error("too late")))
    server.use(mock.get(api("/builds"), () => delay("infinite")))
    const { signal } = new AbortController()

    await expect(http.get("/builds")).rejects.toThrow("too late")
    await expect(http.get("/builds", { signal })).rejects.toThrow("too late")
    expect(timeout).toHaveBeenCalledWith(20_000)
    timeout.mockRestore()
  })

  it("has no time limit in the browser", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout")
    vi.stubGlobal("window", {})
    server.use(mock.get(api("/builds"), () => HttpResponse.json({})))

    await http.get("/builds")

    expect(timeout).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
    timeout.mockRestore()
  })

  it("uses an absolute URL as it is", async () => {
    server.use(
      mock.get("https://elsewhere.test/thing", () => HttpResponse.json("found"))
    )

    const res = await http.get("https://elsewhere.test/thing")

    expect(res.data).toBe("found")
  })

  it.each(["post", "put", "patch"] as const)(
    "sends the body of a %s as JSON, with the access token",
    async (method) => {
      const seen: Record<string, unknown> = {}
      server.use(
        mock[method](api("/builds"), async ({ request }) => {
          seen.type = request.headers.get("content-type")
          seen.auth = request.headers.get("authorization")
          seen.body = await request.json()
          return HttpResponse.json({})
        })
      )

      await http[method]("/builds", { data: { a: 1 }, accessToken: "secret" })

      expect(seen).toEqual({
        type: "application/json",
        auth: "Bearer secret",
        body: { a: 1 },
      })
    }
  )

  it("sends no authorization header without an access token", async () => {
    let auth: string | null = "unset"
    server.use(
      mock.get(api("/builds"), ({ request }) => {
        auth = request.headers.get("authorization")
        return HttpResponse.json({})
      })
    )

    await http.get("/builds")

    expect(auth).toBeNull()
  })

  it("accepts a response without a body", async () => {
    server.use(
      mock.delete(api("/x"), () => new HttpResponse(null, { status: 204 }))
    )

    expect(await http.delete("/x")).toEqual({ data: undefined, status: 204 })
  })

  it("returns text when the response is not JSON", async () => {
    server.use(mock.get(api("/x"), () => HttpResponse.text("0eNabc")))

    expect((await http.get("/x")).data).toBe("0eNabc")
  })

  it("throws the status and the problem details of a failed request", async () => {
    server.use(
      mock.get(api("/x"), () =>
        HttpResponse.json({ title: "Nope" }, { status: 422 })
      )
    )

    const error = await http.get("/x").catch((err) => err)

    expect(error).toBeInstanceOf(HttpError)
    expect(error.response).toEqual({ status: 422, data: { title: "Nope" } })
  })

  it("throws the status when the error body is not valid JSON", async () => {
    server.use(
      mock.get(
        api("/x"),
        () =>
          new HttpResponse("<html>", {
            status: 502,
            headers: { "content-type": "application/json" },
          })
      )
    )

    const error = await http.get("/x").catch((err) => err)

    expect(error.response).toEqual({ status: 502, data: undefined })
  })

  describe("when the token has expired", () => {
    let sent: Array<[string | null, string]>

    beforeEach(() => {
      sent = []
      server.use(
        mock.post(api("/builds"), async ({ request }) => {
          const token = request.headers.get("authorization")
          sent.push([token, await request.text()])
          return token === "Bearer new"
            ? HttpResponse.json({ ok: true })
            : HttpResponse.json({}, { status: 401 })
        })
      )
    })
    afterEach(() => vi.restoreAllMocks())

    const save = () =>
      http.post("/builds", { data: { title: "a" }, accessToken: "old" })

    it("sends the request again with a newer one", async () => {
      vi.spyOn(auth, "fetchNewerToken").mockResolvedValue("new")

      expect((await save()).data).toEqual({ ok: true })
      expect(sent).toEqual([
        ["Bearer old", '{"title":"a"}'],
        ["Bearer new", '{"title":"a"}'],
      ])
    })

    it("fails when there is none, or when it's refused too", async () => {
      const newer = vi.spyOn(auth, "fetchNewerToken")

      newer.mockResolvedValue(undefined)
      await expect(save()).rejects.toMatchObject({ response: { status: 401 } })
      expect(sent).toHaveLength(1)

      newer.mockResolvedValue("refused")
      await expect(save()).rejects.toMatchObject({ response: { status: 401 } })
      expect(sent).toHaveLength(3)
    })
  })
})
