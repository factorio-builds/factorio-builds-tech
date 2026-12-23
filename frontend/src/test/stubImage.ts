import { vi } from "vitest"

interface IStubImageOptions {
  outcome?: "load" | "error" | "pending"
  width?: number
  height?: number
}

// jsdom never loads images. This replaces `new Image()` with one that settles
// right after `src` is set. Undo it with `vi.unstubAllGlobals()`.
export function stubImage({
  outcome = "load",
  width = 100,
  height = 200,
}: IStubImageOptions = {}): { instances: StubbedImage[] } {
  const instances: StubbedImage[] = []

  vi.stubGlobal(
    "Image",
    class extends StubbedImage {
      width = width
      height = height

      constructor() {
        super()
        instances.push(this)
      }

      set src(value: string) {
        this.currentSrc = value
        if (outcome !== "pending") queueMicrotask(() => this.settle(outcome))
      }
      get src() {
        return this.currentSrc
      }
    }
  )

  return { instances }
}

export class StubbedImage {
  currentSrc = ""
  onload: (() => void) | null = null
  onerror: (() => void) | null = null

  settle(outcome: "load" | "error"): void {
    if (outcome === "load") this.onload?.()
    else this.onerror?.()
  }

  addEventListener(): void {}
  removeEventListener(): void {}
}
