import React, { createContext, useContext, useState } from "react"
import ReactMarkdown from "react-markdown"

interface IDescriptionProps {
  children: string
  /** The rest of the page has loaded, so the pictures may use the connection. */
  canLoadPictures: boolean
}

const CanLoadPictures = createContext(false)

// Often a screenshot of a few megabytes, on another host. All pictures at once
// would hold up the scripts and the blueprint on a slow connection.
function Picture({
  src,
  alt,
  title,
}: React.ImgHTMLAttributes<HTMLImageElement>): JSX.Element {
  const canLoad = useContext(CanLoadPictures)
  const [isSettled, setIsSettled] = useState(false)
  const settle = () => setIsSettled(true)

  return (
    <img
      loading="lazy"
      src={canLoad ? src : undefined}
      alt={alt}
      title={title}
      // The height isn't known yet. Without one, all pictures are close together
      // and load as if they were near the viewport.
      style={isSettled ? undefined : { minHeight: 300 }}
      onLoad={settle}
      onError={settle}
    />
  )
}

const components = { img: Picture }

const Description: React.FC<IDescriptionProps> = ({
  children,
  canLoadPictures,
}) => (
  <CanLoadPictures.Provider value={canLoadPictures}>
    <ReactMarkdown components={components}>{children}</ReactMarkdown>
  </CanLoadPictures.Provider>
)

export default Description
