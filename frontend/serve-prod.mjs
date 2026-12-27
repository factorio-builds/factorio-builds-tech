// Minimal Node HTTP shim that hosts the compiled TanStack Start server
// alongside the static client bundle. The default `dev` script handles this
// via Vite middleware; for the production server we just bridge Node's
// http.Server to the standard Web fetch handler the build emits.
import { createServer } from "node:http"
import { createReadStream, statSync, existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { brotliCompress, constants, createGzip, gzip } from "node:zlib"
import { extname, join } from "node:path"
import { Readable } from "node:stream"
import { fileURLToPath } from "node:url"
import { pipeline } from "node:stream/promises"
import { promisify } from "node:util"
import server from "./dist/server/server.js"

const here = fileURLToPath(new URL(".", import.meta.url))
const clientDir = join(here, "dist/client")
const publicDir = join(here, "public")
const port = Number(process.env.PORT ?? 3001)

const mimeMap = {
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
}

function shouldCompress(ext) {
  return [".js", ".mjs", ".css", ".html", ".json", ".svg"].includes(ext)
}

// Unlike pipe(), pipeline() closes the file when the client disconnects, and
// catches read errors, which would otherwise end the process.
function send(...streams) {
  pipeline(...streams).catch((err) => {
    if (err.code !== "ERR_STREAM_PREMATURE_CLOSE") console.error(err)
  })
}

// Each file is compressed once and kept, instead of again for every visitor.
// The files don't change while the server runs.
const compressed = new Map()

const encoders = {
  br: promisify(brotliCompress),
  gzip: promisify(gzip),
}

function compressFile(filePath, encoding) {
  const key = `${encoding}:${filePath}`
  let entry = compressed.get(key)
  if (!entry) {
    entry = { body: undefined }
    entry.done = readFile(filePath)
      .then(encoders[encoding])
      .then((body) => (entry.body = body))
    entry.done.catch(() => compressed.delete(key))
    compressed.set(key, entry)
  }
  return entry
}

// Brotli is smaller, but takes about a second for the largest file. Until it's
// done, visitors get gzip.
async function readCompressed(filePath, req) {
  if (accepts(req, "br")) {
    const { body } = compressFile(filePath, "br")
    if (body) return { encoding: "br", body }
  }
  if (accepts(req, "gzip")) {
    return { encoding: "gzip", body: await compressFile(filePath, "gzip").done }
  }
}

async function serveStaticFile(filePath, req, res) {
  try {
    const stat = statSync(filePath)
    if (!stat.isFile()) return false
    const ext = extname(filePath)
    const headers = {
      "content-type": mimeMap[ext] ?? "application/octet-stream",
      "cache-control": req.url.includes("/assets/")
        ? "public, max-age=31536000, immutable"
        : "public, max-age=300",
    }
    if (shouldCompress(ext)) {
      headers.vary = "accept-encoding"
      const file = await readCompressed(filePath, req)
      if (file) {
        res.writeHead(200, {
          ...headers,
          "content-encoding": file.encoding,
          "content-length": file.body.length,
        })
        res.end(file.body)
        return true
      }
    }
    res.writeHead(200, { ...headers, "content-length": stat.size })
    send(createReadStream(filePath), res)
    return true
  } catch {
    return false
  }
}

// Only HTML: a page is the same for every visitor, but /api/auth/me returns the
// access token, and the size of a compressed secret can give it away (BREACH).
function isHtml(response) {
  return response.headers.get("content-type")?.startsWith("text/html") ?? false
}

function accepts(req, encoding) {
  const accepted = req.headers["accept-encoding"] ?? ""
  return new RegExp(
    `\\b${encoding}\\b(?!\\s*;\\s*q=0(\\.0*)?\\s*(,|$))`
  ).test(accepted)
}

// A page is the same for every visitor who isn't signed in, so it's rendered once
// for all who ask for it at the same time or in the next seconds. Signed-in users
// always get a new page, or they'd miss a change that they have just made.
const PAGE_MAX_AGE_MS = 10_000
// If the API never answers, a render takes minutes to fail. Whoever arrives later
// than this gets a new one, which works once the API is back.
const PAGE_MAX_WAIT_MS = 2_000
const PAGES_MAX_BYTES = 32_000_000

// Facebook, ad networks and newsletters add these to a link, often with another
// value for every click. The website doesn't read them, so the page is the same.
// Other parameters can change the page.
const TRACKING_PARAM =
  /^(utm_\w+|fbclid|igshid|igsh|gclid|gbraid|wbraid|dclid|msclkid|twclid|ttclid|yclid|mc_cid|mc_eid)$/

const pages = new Map()
let pagesBytes = 0

function isShared(req, url) {
  return (
    req.method === "GET" &&
    [...url.searchParams.keys()].every((name) => TRACKING_PARAM.test(name)) &&
    !url.pathname.startsWith("/api/") &&
    // set in src/routes/api/auth.$.ts
    !/\bfactorio_session=/.test(req.headers.cookie ?? "") &&
    (req.headers.accept ?? "").includes("text/html") &&
    accepts(req, "gzip")
  )
}

function forgetPage(key) {
  pagesBytes -= pages.get(key)?.bytes ?? 0
  pages.delete(key)
}

async function renderPage(url) {
  // None of the visitor's other headers, because others get this page too. The
  // host is in the URL.
  const request = new Request(url, { headers: { accept: "text/html" } })
  const response = await server.fetch(request)
  const headers = Object.fromEntries(response.headers)
  const body = Buffer.from(await response.arrayBuffer())
  if (!isHtml(response) || body.length === 0) {
    return { status: response.status, headers, body }
  }
  const compressedBody = await encoders.gzip(body)
  headers.vary = headers.vary
    ? `${headers.vary}, accept-encoding`
    : "accept-encoding"
  headers["content-encoding"] = "gzip"
  headers["content-length"] = compressedBody.length
  return { status: response.status, headers, body: compressedBody }
}

function getPage(requestUrl) {
  const url = new URL(requestUrl)
  url.search = ""
  const key = url.href
  const known = pages.get(key)
  if (known && Date.now() < known.expires) return known.page

  forgetPage(key)
  const entry = {
    page: renderPage(url),
    expires: Date.now() + PAGE_MAX_WAIT_MS,
    bytes: 0,
  }
  pages.set(key, entry)
  entry.page.then(
    ({ status, headers, body }) => {
      // a later render has taken its place
      if (pages.get(key) !== entry) return
      if (status !== 200 || !headers["content-encoding"]) return forgetPage(key)
      entry.expires = Date.now() + PAGE_MAX_AGE_MS
      entry.bytes = body.length
      pagesBytes += body.length
      for (const [oldest, { bytes }] of pages) {
        if (pagesBytes <= PAGES_MAX_BYTES) break
        if (bytes > 0) forgetPage(oldest)
      }
    },
    () => pages.get(key) === entry && forgetPage(key)
  )
  return entry.page
}

const httpServer = createServer(async (req, res) => {
  const base = `http://${req.headers.host}`
  // An exception in this async handler ends the process. "//" and a bad Host
  // header are enough to make new URL() throw.
  if (!URL.canParse(req.url, base)) {
    res.writeHead(400).end()
    return
  }
  const url = new URL(req.url, base)

  // 1) /assets/* → client bundle
  if (url.pathname.startsWith("/assets/")) {
    const filePath = join(clientDir, url.pathname)
    if (existsSync(filePath) && (await serveStaticFile(filePath, req, res))) return
  }

  // 2) Anything that looks like a static asset → public/ first, then client/
  if (url.pathname !== "/" && /\.[a-zA-Z0-9]+$/.test(url.pathname)) {
    const publicPath = join(publicDir, url.pathname)
    if (existsSync(publicPath) && (await serveStaticFile(publicPath, req, res))) return
    const clientPath = join(clientDir, url.pathname)
    if (existsSync(clientPath) && (await serveStaticFile(clientPath, req, res))) return
  }

  // 3) Fall through to the SSR handler (uses Web Fetch API).
  if (isShared(req, url)) {
    try {
      const { status, headers, body } = await getPage(url)
      res.writeHead(status, headers)
      res.end(body)
    } catch (err) {
      console.error(err)
      res.writeHead(500)
      res.end(String(err))
    }
    return
  }
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) {
    if (Array.isArray(v)) v.forEach((vv) => headers.append(k, vv))
    else if (v) headers.set(k, v)
  }
  const init = {
    method: req.method,
    headers,
    body:
      req.method === "GET" || req.method === "HEAD"
        ? undefined
        : req,
    duplex: "half",
  }
  try {
    const response = await server.fetch(new Request(url.toString(), init))
    // Object.fromEntries(headers) would keep only the last Set-Cookie
    const responseHeaders = Object.fromEntries(response.headers)
    const cookies = response.headers.getSetCookie()
    if (cookies.length > 0) responseHeaders["set-cookie"] = cookies
    const body = response.body ? [Readable.fromWeb(response.body)] : []
    if (isHtml(response)) {
      const vary = response.headers.get("vary")
      responseHeaders.vary = vary ? `${vary}, accept-encoding` : "accept-encoding"
      if (
        response.body &&
        req.method !== "HEAD" &&
        !response.headers.has("content-encoding") &&
        accepts(req, "gzip")
      ) {
        delete responseHeaders["content-length"]
        responseHeaders["content-encoding"] = "gzip"
        // without the flush, zlib would hold back the parts of a streamed page
        body.push(createGzip({ flush: constants.Z_SYNC_FLUSH }))
      }
    }
    res.writeHead(response.status, responseHeaders)
    if (body.length > 0) await pipeline(...body, res)
    else res.end()
  } catch (err) {
    // the client left
    if (err.code === "ERR_STREAM_PREMATURE_CLOSE") return
    console.error(err)
    // cut the connection, or a broken page would look like a complete one
    if (res.headersSent) return res.destroy()
    res.writeHead(500)
    res.end(String(err))
  }
})

httpServer.listen(port, () => {
  console.log(`TSS prod server: http://localhost:${port}`)
})

// In a container this is process 1, which ignores these signals unless it
// handles them. Docker then waits 10 seconds, and kills it in the middle of the
// responses that are left.
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => httpServer.close(() => process.exit()))
}
