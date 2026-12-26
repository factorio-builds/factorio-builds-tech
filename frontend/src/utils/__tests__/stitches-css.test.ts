// @vitest-environment node
import { insertStitchesCss, STITCHES_PLACEHOLDER } from "../stitches-css"

const encoder = new TextEncoder()

function page(chunks: Uint8Array[], contentType = "text/html; charset=utf-8") {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk))
      controller.close()
    },
  })
  return new Response(body, {
    status: 404,
    headers: { "content-type": contentType, "x-page": "1" },
  })
}

const css = () => ".a{content:'$&'}"
const HTML = `<title>${STITCHES_PLACEHOLDER}</title><style>${STITCHES_PLACEHOLDER}</style><p>é</p>`
const EXPECTED = `<title>${STITCHES_PLACEHOLDER}</title><style>.a{content:'$&'}</style><p>é</p>`

it("puts the styles in the page and keeps the status and headers", async () => {
  const response = insertStitchesCss(page([encoder.encode(HTML)]), css)

  expect(await response.text()).toBe(EXPECTED)
  expect(response.status).toBe(404)
  expect(response.headers.get("x-page")).toBe("1")
})

it("works wherever the page is split", async () => {
  const bytes = encoder.encode(HTML)
  for (let i = 1; i < bytes.length; i++) {
    const response = page([bytes.slice(0, i), bytes.slice(i)])
    expect(await insertStitchesCss(response, css).text()).toBe(EXPECTED)
  }
})

it("leaves a page without styles as it is", async () => {
  const response = insertStitchesCss(page([encoder.encode("<p>é</p>")]), css)
  expect(await response.text()).toBe("<p>é</p>")
})

it("stops rendering when the client is gone", async () => {
  const cancel = vi.fn()
  const response = new Response(new ReadableStream({ cancel }), {
    headers: { "content-type": "text/html" },
  })
  await insertStitchesCss(response, css).body?.cancel()
  await vi.waitFor(() => expect(cancel).toHaveBeenCalled())
})

it.each([
  ["JSON", page([], "application/json")],
  ["an answer without a body", new Response(null, { status: 307 })],
])("leaves %s as it is", (_, response) => {
  expect(insertStitchesCss(response, css)).toBe(response)
})
