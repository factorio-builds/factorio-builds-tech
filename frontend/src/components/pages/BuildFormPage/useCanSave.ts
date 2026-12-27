import { useMemo } from "react"
import getConfig from "../../../utils/config"
import { getSmallRendering } from "../../../utils/image"
import useImage from "../../../hooks/useImage"
import { IStep2Props } from "./step-2.component"

const { publicRuntimeConfig } = getConfig()

function useCanSave(
  payloadData: IStep2Props["payloadData"],
  submitStatus: IStep2Props["submitStatus"],
  formikProps: IStep2Props["formikProps"],
  isReadingCover: boolean
): {
  canSave: boolean
  waitingForRender: boolean
  renderFailed: boolean
  waitingForCover: boolean
} {
  const selectedImageHref = useMemo(() => {
    if (payloadData.type === "blueprint") {
      return payloadData._links.rendering?.href || formikProps.values.cover.url
    }

    return formikProps.values.cover.hash
      ? getSmallRendering(
          `${publicRuntimeConfig.apiUrl}/images/renderings/${formikProps.values.cover.hash}`
        )
      : null
  }, [
    payloadData._links.rendering?.href,
    formikProps.values.cover.url,
    formikProps.values.cover.hash,
  ])
  const { loaded: renderIsReady, error: renderFailed } = useImage(
    selectedImageHref || undefined,
    // the build can't be saved without it
    { retry: true }
  )

  const { __operation, cover } = formikProps.values
  // an edited build keeps its cover when no other image is picked
  const waitingForCover =
    cover.type === "file" &&
    (isReadingCover || (__operation === "CREATE" && !cover.file))

  const { canSave, waitingForRender } = useMemo(() => {
    const waitingForRender =
      formikProps.values.cover.type === "hash" && !renderIsReady

    return {
      canSave:
        !waitingForRender &&
        !waitingForCover &&
        !submitStatus.loading &&
        formikProps.isValid,
      waitingForRender,
    }
  }, [
    renderIsReady,
    waitingForCover,
    submitStatus.loading,
    formikProps.isValid,
    formikProps.values.cover.type,
  ])

  return { canSave, waitingForRender, renderFailed, waitingForCover }
}

export default useCanSave
