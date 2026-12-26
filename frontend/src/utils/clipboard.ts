/** Copies a text, which may still have to load. */
export async function copyText(text: string | Promise<string>): Promise<void> {
  if (typeof text === "string") return navigator.clipboard.writeText(text)

  // Safari only allows a copy during the click, so it gets the promise.
  if (typeof ClipboardItem !== "undefined") {
    const blob = text.then((t) => new Blob([t], { type: "text/plain" }))
    try {
      return await navigator.clipboard.write([
        new ClipboardItem({ "text/plain": blob }),
      ])
    } catch {
      // older browsers don't take a promise
    }
  }
  return navigator.clipboard.writeText(await text)
}
