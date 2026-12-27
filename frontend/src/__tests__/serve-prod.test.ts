// @vitest-environment node
import { spawn, type ChildProcess } from "node:child_process"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { brotliDecompressSync, gunzipSync, gzipSync } from "node:zlib"

// Stands in for the build, which the tests run without.
const APP = `
  const html = { "content-type": "text/html; charset=utf-8" }
  const page = "<p>solar field</p>".repeat(200)
  let state = "rendering"
  let rendered = 0
  let visits = 0
  let release

  const routes = {
    "/": () => new Response(page, { headers: { ...html, "content-length": page.length } }),
    "/login": () => {
      const headers = new Headers(html)
      headers.append("set-cookie", "a=1")
      headers.append("set-cookie", "b=2")
      return new Response(page, { headers })
    },
    "/json": () => Response.json({ page }),
    "/encoded": () => new Response("br", { headers: { ...html, "content-encoding": "br" } }),
    "/not-modified": () => new Response(null, { status: 304, headers: html }),
    // sends the first part and never the rest
    "/unfinished": () => new Response(new ReadableStream({
      start: (page) => page.enqueue(Buffer.from("<p>first part</p>")),
      cancel: () => { state = "cancelled" },
    }), { headers: html }),
    "/broken": () => new Response(new ReadableStream({
      start: (page) => page.enqueue(Buffer.from("<p>first part</p>")),
      pull: (page) => page.error(new Error("render failed")),
    }, { highWaterMark: 2 }), { headers: html }),
    "/large": () => new Response(new ReadableStream({
      pull: (page) => {
        page.enqueue(Buffer.alloc(1_000_000))
        if (++rendered === 100) page.close()
      },
    }), { headers: html }),
    "/visit": async (request) => {
      const visit = ++visits
      await new Promise((resolve) => setTimeout(resolve, 100))
      return new Response([visit, ...request.headers.keys()].join(), { headers: html })
    },
    "/api/visit": () => new Response(String(++visits), { headers: html }),
    "/failing": () => new Response(String(++visits), { status: 500, headers: html }),
    "/throwing": () => {
      if (++visits === 1) throw new Error("render failed")
      return new Response(String(visits), { headers: html })
    },
    "/hanging": async () => {
      const visit = ++visits
      if (visit === 1) await new Promise((resolve) => (release = resolve))
      return new Response(String(visit), { headers: html })
    },
    "/release": () => {
      release()
      return new Response("released")
    },
    "/state": () => new Response(state),
    "/rendered": () => new Response(String(rendered)),
  }

  export default { fetch: (request) => routes[new URL(request.url).pathname](request) }
`

let dir: string
let port: number
let child: ChildProcess

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const probe = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as net.AddressInfo
      probe.close(() => resolve(port))
    })
  })
}

// Written to the socket as is, because HTTP clients refuse malformed requests.
function send(request: string, { hangUp = false } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    let response = ""
    const socket = net.connect(port, "127.0.0.1", () => socket.write(request))
    socket.on("data", (data) => {
      response += data.toString("latin1")
      if (hangUp) socket.destroy()
    })
    socket.on("close", () => resolve(response))
    socket.on("error", reject)
  })
}

const raw = (target: string, host = "localhost") =>
  `GET ${target} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`

interface Options {
  method?: string
  encoding?: string
  /** More header lines. */
  headers?: string[]
  /** 1.0 leaves out the chunk sizes, so that the rest is the body as is. */
  version?: string
}

function open(
  target: string,
  {
    method = "GET",
    encoding = "gzip",
    headers = [],
    version = "1.0",
  }: Options = {}
): net.Socket {
  const socket = net.connect(port, "127.0.0.1")
  const lines = [
    `${method} ${target} HTTP/${version}`,
    "Host: localhost",
    "Connection: close",
    `Accept-Encoding: ${encoding}`,
    ...headers,
  ]
  socket.write(`${lines.join("\r\n")}\r\n\r\n`)
  return socket
}

async function get(target: string, options?: Options) {
  const chunks: Buffer[] = []
  for await (const chunk of open(target, options)) chunks.push(chunk)
  const response = Buffer.concat(chunks)
  const end = response.indexOf("\r\n\r\n")

  return {
    head: response.subarray(0, end).toString().toLowerCase(),
    body: response.subarray(end + 4),
  }
}

const PAGE = "<p>solar field</p>".repeat(200)

const SCRIPT = "console.log('solar field')\n".repeat(200)

describe("serve-prod", () => {
  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "serve-prod-"))
    fs.copyFileSync("serve-prod.mjs", path.join(dir, "serve-prod.mjs"))
    fs.mkdirSync(path.join(dir, "dist/server"), { recursive: true })
    fs.writeFileSync(path.join(dir, "package.json"), `{ "type": "module" }`)
    fs.writeFileSync(path.join(dir, "dist/server/server.js"), APP)
    fs.mkdirSync(path.join(dir, "public"))
    fs.writeFileSync(path.join(dir, "public/large.bin"), "")
    fs.truncateSync(path.join(dir, "public/large.bin"), 50_000_000)

    fs.mkdirSync(path.join(dir, "dist/client/assets"), { recursive: true })
    fs.writeFileSync(path.join(dir, "dist/client/assets/app.js"), SCRIPT)

    port = await freePort()
    // the low limit makes files that stay open visible
    child = spawn(
      "sh",
      ["-c", `ulimit -n 64; exec "$0" serve-prod.mjs`, process.execPath],
      {
        cwd: dir,
        env: { ...process.env, PORT: String(port) },
        stdio: ["ignore", "pipe", "ignore"],
      }
    )
    await new Promise((resolve) => child.stdout?.once("data", resolve))
  })

  afterEach(() => {
    // not SIGTERM, which waits for the responses that never end
    child.kill("SIGKILL")
    fs.rmSync(dir, { recursive: true })
  })

  it.each([
    ["a target of //", raw("//")],
    ["a target that is not a URL", raw("http://[/")],
    ["a Host header that is not a host", raw("/", "a b")],
    ["an empty Host header", raw("/", "")],
  ])("answers 400 to %s and stays up", async (_, request) => {
    expect(await send(request)).toMatch(/^HTTP\/1\.1 400 /)
    expect(await send(raw("/"))).toMatch(/^HTTP\/1\.1 200 /)
  })

  it("stops when it's asked to, after the responses in progress", async () => {
    const exitCode = new Promise((resolve) => child.once("exit", resolve))
    const visit = get("/visit")
    await vi.waitFor(async () =>
      expect((await get("/state")).head).toContain(" 200 ")
    )
    child.kill("SIGTERM")

    expect(gunzipSync((await visit).body).toString()).toMatch(/^1/)
    expect(await exitCode).toBe(0)
  })

  it("closes a file when the client hangs up", async () => {
    for (let i = 0; i < 80; i++) {
      await send(raw("/large.bin"), { hangUp: true })
    }
    expect(await send(raw("/"))).toMatch(/^HTTP\/1\.1 200 /)
  })

  it("sends a script as gzip first, and as brotli once that is ready", async () => {
    const first = await get("/assets/app.js", { encoding: "gzip, br" })
    expect(first.head).toContain("content-encoding: gzip")
    expect(first.head).toContain(`content-length: ${first.body.length}`)
    expect(first.head).toContain("vary: accept-encoding")
    expect(gunzipSync(first.body).toString()).toBe(SCRIPT)

    await vi.waitFor(async () => {
      const { head, body } = await get("/assets/app.js", {
        encoding: "gzip, br",
      })
      expect(head).toContain("content-encoding: br")
      expect(head).toContain("immutable")
      expect(brotliDecompressSync(body).toString()).toBe(SCRIPT)
    })
    expect((await get("/assets/app.js")).head).toContain(
      "content-encoding: gzip"
    )
  })

  it("compresses a script only once", async () => {
    await get("/assets/app.js")
    fs.writeFileSync(path.join(dir, "dist/client/assets/app.js"), "changed")

    const { body } = await get("/assets/app.js")
    expect(gunzipSync(body).toString()).toBe(SCRIPT)
  })

  it("sends a script as is to a client without compression", async () => {
    const { head, body } = await get("/assets/app.js", { encoding: "" })
    expect(head).not.toContain("content-encoding")
    expect(head).toContain("vary: accept-encoding")
    expect(body.toString()).toBe(SCRIPT)
  })

  it("compresses a page", async () => {
    const { head, body } = await get("/")

    expect(head).toContain("content-encoding: gzip")
    expect(head).toContain("vary: accept-encoding")
    expect(head).not.toContain("content-length")
    expect(gunzipSync(body).toString()).toBe(PAGE)
  })

  it.each(["", "br", "gzip;q=0", "gzip; q=0.0, br"])(
    "does not compress for a client that accepts %j",
    async (encoding) => {
      const { head, body } = await get("/", { encoding })

      expect(head).not.toContain("content-encoding")
      expect(head).toContain("vary: accept-encoding")
      expect(body.toString()).toBe(PAGE)
    }
  )

  it.each([
    ["JSON, which can hold an access token", "/json", "GET"],
    ["an answer to HEAD", "/", "HEAD"],
    ["an answer without a body", "/not-modified", "GET"],
  ])("does not compress %s", async (_, target, method) => {
    const { head } = await get(target, { method })
    expect(head).not.toContain("content-encoding")
  })

  it("does not compress twice", async () => {
    const { head, body } = await get("/encoded")
    expect(head).toContain("content-encoding: br")
    expect(body.toString()).toBe("br")
  })

  it("keeps every cookie", async () => {
    const { head } = await get("/login")
    expect(head).toContain("content-encoding: gzip")
    expect(head).toContain("set-cookie: a=1\r\nset-cookie: b=2")
  })

  it("sends each part of a page as soon as it is rendered", async () => {
    const socket = open("/unfinished")
    const part = gzipSync("").subarray(0, 4)
    let response = Buffer.alloc(0)
    for await (const chunk of socket) {
      response = Buffer.concat([response, chunk])
      const start = response.indexOf(part)
      if (start === -1 || response.length < start + 20) continue
      const text = gunzipSync(response.subarray(start), {
        finishFlush: 2, // Z_SYNC_FLUSH accepts an unfinished page
      }).toString()
      expect(text).toBe("<p>first part</p>")
      break
    }
  })

  it("stops rendering when the client hangs up", async () => {
    const socket = open("/unfinished")
    await new Promise((resolve) => socket.once("data", resolve))
    socket.destroy()

    await vi.waitFor(async () => {
      expect((await get("/state")).body.toString()).toBe("cancelled")
    })
  })

  it("waits for a slow client", async () => {
    const socket = open("/large", { encoding: "" })
    await new Promise((resolve) => socket.once("readable", resolve))

    const { body } = await get("/rendered")
    socket.destroy()
    expect(Number(body)).toBeLessThan(50)
  })

  it("cuts the connection when a page breaks halfway", async () => {
    const { body } = await get("/broken", { version: "1.1" })
    // the end marker of a complete response
    expect(body.toString("latin1")).not.toMatch(/0\r\n\r\n$/)
    expect((await get("/")).head).toContain("200 ok")
  })

  describe("for a browser", () => {
    const accept = "Accept: text/html,*/*;q=0.8"
    const visit = async (target = "/visit", ...headers: string[]) => {
      const response = await get(target, { headers: [accept, ...headers] })
      return gunzipSync(response.body).toString()
    }

    it("renders a page once for visitors who aren't signed in", async () => {
      const [first, second] = await Promise.all([
        visit("/visit", "X-Of-First: 1", "Cookie: a=1"),
        visit(),
      ])
      // without the headers of the visitor
      expect(first).toBe("1,accept")
      expect(second).toBe(first)
      expect(await visit()).toBe(first)

      const { head, body } = await get("/visit", { headers: [accept] })
      expect(head).toContain("vary: accept-encoding")
      expect(head).toContain(`content-length: ${body.length}`)
    })

    it("renders a page for each signed-in user", async () => {
      expect(await visit()).toMatch(/^1,/)
      expect(await visit("/visit", "Cookie: a=1; factorio_session=x")).toMatch(
        /^2,.*cookie/
      )
      expect(await visit()).toMatch(/^1,/)
    })

    it("shares a page between links that only differ in their click id", async () => {
      const page = await visit()
      expect(page).toMatch(/^1,/)
      expect(await visit("/visit?fbclid=abc")).toBe(page)
      expect(await visit("/visit?utm_source=x&gclid=d%26f")).toBe(page)
    })

    it.each([
      "/visit?a=1",
      "/visit?fbclid=abc&a=1",
      "/visit?xfbclid=abc",
      "/api/visit",
      "/failing",
    ])(
      "doesn't keep %s",
      async (target) => {
        expect(await visit(target)).toMatch(/^1/)
        expect(await visit(target)).toMatch(/^2/)
      }
    )

    it("renders again when a render hangs, and keeps the later page", async () => {
      const first = visit("/hanging")
      await vi.waitFor(
        async () => {
          const next = visit("/hanging")
          const timeout = new Promise((resolve) => setTimeout(resolve, 300))
          expect(await Promise.race([next, timeout])).toBe("2")
        },
        { timeout: 4_000 }
      )

      await get("/release")
      expect(await first).toBe("1")
      expect(await visit("/hanging")).toBe("2")
    })

    it("renders again after an exception", async () => {
      expect((await get("/throwing", { headers: [accept] })).head).toContain(
        " 500 "
      )
      expect(await visit("/throwing")).toBe("2")
    })
  })
})
