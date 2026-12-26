/** Stands in for the styles while the server renders a page. */
export const STITCHES_PLACEHOLDER = "/*stitches*/"

// with the tags, which the text of a page can't contain unescaped
const ELEMENT_END = `>${STITCHES_PLACEHOLDER}</style>`

/** Replaces the placeholder in a streamed page, without waiting for its end. */
export function insertStitchesCss(
  response: Response,
  getCss: () => string
): Response {
  const isHtml = response.headers.get("content-type")?.startsWith("text/html")
  if (!response.body || !isHtml) return response

  // what has been read while the placeholder wasn't found yet
  let start: Buffer | undefined = Buffer.alloc(0)

  const body = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        if (!start) return controller.enqueue(chunk)

        // the placeholder can be split over two chunks
        start = Buffer.concat([start, chunk])
        const index = start.indexOf(ELEMENT_END)
        if (index === -1) return

        const css = Buffer.from(`>${getCss()}</style>`)
        const rest = start.subarray(index + ELEMENT_END.length)
        controller.enqueue(Buffer.concat([start.subarray(0, index), css, rest]))
        start = undefined
      },
      flush(controller) {
        if (start?.length) controller.enqueue(start)
      },
    })
  )

  return new Response(body, response)
}
