// @vitest-environment node
import { knownBug } from "../../test/knownBug"
import { signCookie, verifyCookie } from "../signed-cookie"

describe("signed cookies", () => {
  it("returns what was signed", async () => {
    const payload = { name: "Zoé", tokens: ["a+/=", "b"] }

    const signed = await signCookie(payload, "secret")

    expect(signed).toMatch(/^[\w-]+\.[\w-]+$/)
    expect(await verifyCookie(signed, "secret")).toEqual(payload)
  })

  it("rejects a cookie signed with another secret", async () => {
    const signed = await signCookie({ admin: false }, "secret")

    expect(await verifyCookie(signed, "other")).toBeNull()
  })

  it("rejects a cookie whose content was changed", async () => {
    const signed = await signCookie({ admin: false }, "secret")
    const forged = await signCookie({ admin: true }, "guess")
    const mixed = `${forged.split(".")[0]}.${signed.split(".")[1]}`

    expect(await verifyCookie(mixed, "secret")).toBeNull()
  })

  it.each(["", "no-dot", ".signature-only", "body-only."])(
    "rejects the malformed cookie %j",
    async (value) => {
      expect(await verifyCookie(value, "secret")).toBeNull()
    }
  )

  it("rejects a signature that is not base64", async () => {
    await knownBug("atob throws, so the request fails with a 500", async () =>
      expect(await verifyCookie("body.%%%", "secret")).toBeNull()
    )
  })
})
