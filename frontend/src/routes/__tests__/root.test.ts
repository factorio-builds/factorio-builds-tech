import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { Route } from "../__root"

const dir = join(__dirname, "../../design/fonts")
const css = readFileSync(join(dir, "fonts.css"), "utf8")

// A stylesheet on a host that does not answer leaves the page blank.
it("the head links to no other host", async () => {
  const head = await Route.options.head?.({} as never)

  expect(head?.links).not.toHaveLength(0)
  for (const link of head?.links ?? []) {
    expect(link?.href).toMatch(/^\/(?!\/)/)
  }
})

it("every font is a file of this repository", () => {
  const urls = [...css.matchAll(/url\((.+?)\)/g)].map((match) => match[1])

  expect(urls).toHaveLength(10)
  for (const url of urls) {
    expect(existsSync(join(dir, url.replace("?no-inline", "")))).toBe(true)
  }
})
