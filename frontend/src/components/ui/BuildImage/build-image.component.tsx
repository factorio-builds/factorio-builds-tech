import React, { useEffect, useMemo, useRef, useState } from "react"
import { IThinBuild } from "../../../types/models"
import * as S from "./build-image.styles"

const getSrc = (href: string, width: number) =>
  `${href}?width=${width}&format=jpg&quality=75`

// steps of 100px, none wider than the stored image
const generateSrcSet = (image: IThinBuild["_links"]["cover"]) => {
  const steps = Math.max(Math.floor(image.width / 100), 1)

  return Array.from({ length: steps }, (_, index) => (index + 1) * 100)
    .map((width) => `${getSrc(image.href, width)} ${width}w`)
    .join(", ")
}

// how long to wait before a failed image is tried again. A missing image fails
// every time, and is given up after the last one
const RETRY_DELAYS = [2_000, 10_000, 60_000]

interface IBuildImageProps {
  image: IThinBuild["_links"]["cover"]
  // the rendered width. Not "auto": when the window is resized, Chromium then
  // downloads every loaded cover again
  sizes: string
  // only keep the space for the image, don't load it yet
  isDeferred?: boolean
}

function BuildImage({
  image,
  sizes,
  isDeferred = false,
}: IBuildImageProps): JSX.Element {
  const imageRef = useRef<HTMLImageElement | null>(null)
  const [failure, setFailure] = useState({ href: "", count: 0, isHidden: false })
  const srcSet = useMemo(
    () => generateSrcSet(image),
    [image.href, image.width]
  )

  const failureCount = failure.href === image.href ? failure.count : 0
  const hasFailed = failureCount > 0 && failure.isHidden

  const fail = () =>
    setFailure({ href: image.href, count: failureCount + 1, isHidden: true })

  useEffect(() => {
    // a server-rendered image can fail before React listens for the error.
    // Without `currentSrc` it is only waiting to come near the viewport.
    const imgEl = imageRef.current
    if (imgEl?.complete && imgEl.currentSrc && imgEl.naturalWidth === 0) {
      fail()
    }
  }, [])

  useEffect(() => {
    if (!hasFailed) return

    // covers load while scrolling, so a lost connection hides the next ones
    const retry = () => setFailure((prev) => ({ ...prev, isHidden: false }))
    window.addEventListener("online", retry)
    const delay = RETRY_DELAYS[failureCount - 1]
    const timer = delay ? window.setTimeout(retry, delay) : undefined

    return () => {
      window.removeEventListener("online", retry)
      window.clearTimeout(timer)
    }
  }, [hasFailed, failureCount])

  return (
    <S.OuterWrapper
      style={{ "--ratio": image.width / image.height } as React.CSSProperties}
    >
      <S.InnerWrapper>
        {!hasFailed && !isDeferred && (
          <img
            // `loading` and `sizes` come before the sources: React sets the
            // attributes in this order, and a source alone starts a download
            loading="lazy"
            sizes={sizes}
            srcSet={srcSet}
            src={getSrc(image.href, 500)}
            ref={imageRef}
            onError={fail}
            style={{ width: "100%", height: "auto" }}
            alt=""
          />
        )}
      </S.InnerWrapper>
    </S.OuterWrapper>
  )
}

export default BuildImage
