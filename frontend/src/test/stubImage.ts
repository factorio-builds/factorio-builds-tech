import { vi } from "vitest"

interface IStubImageOptions {
  outcome?: "load" | "error" | "pending"
  width?: number
  height?: number
}

interface IStubbedImage {
  src: string
  settle: (outcome: "load" | "error") => void
}

// jsdom never loads images. This replaces `new Image()` with one that settles
// by itself, or when the test calls `settle` if it is pending.
export function stubImage({
  outcome = "load",
  width = 100,
  height = 200,
}: IStubImageOptions = {}): { instances: IStubbedImage[] } {
  const instances: IStubbedImage[] = []

  vi.stubGlobal(
    "Image",
    class extends EventTarget implements IStubbedImage {
      src = ""
      width = width
      height = height
      onload?: () => void
      onerror?: () => void

      constructor() {
        super()
        instances.push(this)
        if (outcome !== "pending") queueMicrotask(() => this.settle(outcome))
      }

      settle(type: "load" | "error") {
        this[`on${type}`]?.()
        this.dispatchEvent(new Event(type))
      }
    }
  )

  return { instances }
}
