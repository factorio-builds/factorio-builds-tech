import { useState, useEffect } from "react"

// Waits before a failed image is loaded again. After the last one it's given up.
const RETRY_DELAYS_MS = [2_000, 5_000, 10_000, 30_000, 60_000]

interface IUseImageOptions {
  retry?: boolean
}

const useImage = (src?: string, { retry = false }: IUseImageOptions = {}) => {
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(false)
  const [fetching, setFetching] = useState(false)

  useEffect(() => {
    if (!src) {
      return
    }

    let image: HTMLImageElement | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let failures = 0

    const load = () => {
      timer = undefined
      setFetching(true)

      image = new Image()
      image.src = src
      image.onload = () => {
        setLoaded(true)
        setError(false)
        setFetching(false)
      }
      image.onerror = () => {
        setError(true)
        setFetching(false)
        if (retry && failures < RETRY_DELAYS_MS.length) {
          timer = setTimeout(load, RETRY_DELAYS_MS[failures])
          failures++
        }
      }
    }

    const retryNow = () => {
      if (timer === undefined) return
      clearTimeout(timer)
      load()
    }

    setLoaded(false)
    setError(false)
    load()
    window.addEventListener("online", retryNow)

    return () => {
      clearTimeout(timer)
      window.removeEventListener("online", retryNow)
      if (image) {
        image.onerror = null
        image.onload = null
      }
    }
  }, [src, retry])

  return { loaded, error, fetching }
}

export default useImage
