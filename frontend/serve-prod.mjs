// Minimal Node HTTP shim that hosts the compiled TanStack Start server
// alongside the static client bundle. The default `dev` script handles this
// via Vite middleware; for the production server we just bridge Node's
// http.Server to the standard Web fetch handler the build emits.
import { createServer } from "node:http"
import { createReadStream, statSync, existsSync } from "node:fs"
import { constants, createGzip } from "node:zlib"
import { extname, join } from "node:path"
import { Readable } from "node:stream"
import { fileURLToPath } from "node:url"
import { pipeline } from "node:stream/promises"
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

function serveStaticFile(filePath, req, res) {
  try {
    const stat = statSync(filePath)
    if (!stat.isFile()) return false
    const ext = extname(filePath)
    const acceptsGzip = (req.headers["accept-encoding"] ?? "").includes("gzip")
    const baseHeaders = {
      "content-type": mimeMap[ext] ?? "application/octet-stream",
      "cache-control": req.url.includes("/assets/")
        ? "public, max-age=31536000, immutable"
        : "public, max-age=300",
    }
    if (acceptsGzip && shouldCompress(ext)) {
      res.writeHead(200, {
        ...baseHeaders,
        "content-encoding": "gzip",
        vary: "accept-encoding",
      })
      send(createReadStream(filePath), createGzip(), res)
    } else {
      res.writeHead(200, { ...baseHeaders, "content-length": stat.size })
      send(createReadStream(filePath), res)
    }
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

function acceptsGzip(req) {
  const accepted = req.headers["accept-encoding"] ?? ""
  return /\bgzip\b(?!\s*;\s*q=0(\.0*)?\s*(,|$))/.test(accepted)
}

createServer(async (req, res) => {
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
    if (existsSync(filePath) && serveStaticFile(filePath, req, res)) return
  }

  // 2) Anything that looks like a static asset → public/ first, then client/
  if (url.pathname !== "/" && /\.[a-zA-Z0-9]+$/.test(url.pathname)) {
    const publicPath = join(publicDir, url.pathname)
    if (existsSync(publicPath) && serveStaticFile(publicPath, req, res)) return
    const clientPath = join(clientDir, url.pathname)
    if (existsSync(clientPath) && serveStaticFile(clientPath, req, res)) return
  }

  // 3) Fall through to the SSR handler (uses Web Fetch API).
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
        acceptsGzip(req)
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
}).listen(port, () => {
  console.log(`TSS prod server: http://localhost:${port}`)
})
