// A stand-in for the GitHub endpoints that the identity server's OAuth login
// uses. Every login succeeds immediately as the same user. Runs in
// docker-compose.ci.yaml under the network aliases github.com and
// api.github.com, so the real login code is exercised without a GitHub app.
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { createServer } from "node:https"

const user = {
  id: 424242,
  login: "e2e-engineer",
  // the longest name that is allowed, in letters that make for long tokens
  name: "Ж".repeat(100),
  email: "e2e-engineer@example.com",
}

function handle(req) {
  const url = new URL(req.url, `https://${req.headers.host}`)

  switch (url.pathname) {
    case "/login/oauth/authorize": {
      const callback = new URL(url.searchParams.get("redirect_uri"))
      callback.searchParams.set("code", randomUUID())
      callback.searchParams.set("state", url.searchParams.get("state"))
      return { status: 302, headers: { location: callback.href } }
    }
    case "/login/oauth/access_token":
      return { json: { access_token: randomUUID(), token_type: "bearer" } }
    case "/user":
      return { json: user }
    case "/user/emails":
      return { json: [{ email: user.email, primary: true, verified: true }] }
    default:
      return { status: 404, json: { message: "Not Found" } }
  }
}

createServer(
  {
    cert: readFileSync("/certs/cert.pem"),
    key: readFileSync("/certs/key.pem"),
  },
  (req, res) => {
    const { status = 200, headers = {}, json } = handle(req)
    console.log(req.method, req.headers.host, req.url.split("?")[0], status)
    req.resume()
    res.writeHead(status, { "content-type": "application/json", ...headers })
    res.end(json ? JSON.stringify(json) : undefined)
  }
).listen(443)
