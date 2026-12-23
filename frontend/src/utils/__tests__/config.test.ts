import { publicConfigScript, publicRuntimeConfig } from "../config"

describe("publicConfigScript", () => {
  it("can't be used to close the script element", () => {
    const script = publicConfigScript({
      ...publicRuntimeConfig,
      webUrl: "</script><script>alert(1)</script>",
    })

    expect(script).not.toContain("<")
  })

  it("evaluates to the config", () => {
    const script = publicConfigScript(publicRuntimeConfig)
    const json = script.replace("globalThis.__PUBLIC_CONFIG__=", "")

    expect(JSON.parse(json)).toEqual(publicRuntimeConfig)
  })
})
