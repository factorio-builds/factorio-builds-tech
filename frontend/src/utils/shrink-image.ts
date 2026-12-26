// The site keeps covers at 800px. Twice that leaves the final scaling, and the
// choice of its quality, to the server.
const MAX_SIDE = 1600
const QUALITY = 0.92

// not GIF, which can be animated
const SHRINKABLE = ["image/png", "image/jpeg"]

/**
 * Makes a photo or screenshot smaller before it is uploaded. Returns the file as
 * it is when that isn't needed, or doesn't work.
 */
export async function shrinkImage(
  file: File,
  image: HTMLImageElement
): Promise<File> {
  const scale = MAX_SIDE / Math.max(image.width, image.height)
  if (scale >= 1 || !SHRINKABLE.includes(file.type)) return file

  try {
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))

    const context = canvas.getContext("2d")
    if (!context) return file
    context.imageSmoothingQuality = "high"
    context.drawImage(image, 0, 0, canvas.width, canvas.height)

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", QUALITY)
    )
    if (!blob || blob.size >= file.size) return file

    const name = file.name.replace(/\.[^.]*$/, "") + ".jpg"
    return new File([blob], name, { type: blob.type })
  } catch {
    return file
  }
}
