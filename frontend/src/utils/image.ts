// The API resizes images to a width in steps of 100px, only with these settings.
export const getResizedImage = (href: string, width: number): string =>
  `${href}?width=${width}&format=jpg&quality=75`

// for a rendering that is shown 200px wide, on a screen with a density of 3
export const getSmallRendering = (href: string): string =>
  getResizedImage(href, 600)
