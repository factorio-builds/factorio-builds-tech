// @vitest-environment node
import { spawn, type ChildProcess } from "node:child_process"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"

// Stands in for the build, which the tests run without.
const APP = `export default { fetch: () => new Response("page") }`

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

const get = (target: string, host = "localhost") =>
  `GET ${target} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`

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
    child.kill()
    fs.rmSync(dir, { recursive: true })
  })

  it.each([
    ["a target of //", get("//")],
    ["a target that is not a URL", get("http://[/")],
    ["a Host header that is not a host", get("/", "a b")],
    ["an empty Host header", get("/", "")],
  ])("answers 400 to %s and stays up", async (_, request) => {
    expect(await send(request)).toMatch(/^HTTP\/1\.1 400 /)
    expect(await send(get("/"))).toMatch(/^HTTP\/1\.1 200 /)
  })

  it("closes a file when the client hangs up", async () => {
    for (let i = 0; i < 80; i++) {
      await send(get("/large.bin"), { hangUp: true })
    }
    expect(await send(get("/"))).toMatch(/^HTTP\/1\.1 200 /)
  })
})
