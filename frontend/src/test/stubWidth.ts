import { vi } from "vitest"

// jsdom has no layout. This reports the same width for every observed element.
export function stubWidth(width: number): void {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private callback: ResizeObserverCallback) {}
      observe() {
        this.callback(
          [{ contentRect: { width, height: 500 } } as ResizeObserverEntry],
          this as never
        )
      }
      unobserve() {}
      disconnect() {}
    }
  )
}
