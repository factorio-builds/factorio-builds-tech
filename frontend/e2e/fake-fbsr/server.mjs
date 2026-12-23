// A stand-in for the blueprint renderer, which needs a Factorio install. It
// answers every valid request with the same image, and is as strict about
// requests as the real one. fbsr/smoke-test.sh tests the real renderer.
import { readFileSync } from "node:fs"
import { createServer } from "node:http"

const image = readFileSync("/app/rendering.png")

function handle(req, body) {
  if (req.method !== "POST" || req.url !== "/blueprint") return 404
  // the real server doesn't read chunked bodies
  if (!req.headers["content-length"]) return 400

  const { blueprint, "return-single-image": singleImage } = JSON.parse(body)
  return blueprint?.startsWith("0") && singleImage === true ? 200 : 400
}

createServer(async (req, res) => {
  let body = ""
  for await (const chunk of req) body += chunk

  const status = handle(req, body)
  console.log(req.method, req.url, status)
  res.writeHead(status, { "content-type": "image/png" })
  res.end(status === 200 ? image : undefined)
}).listen(8080)
