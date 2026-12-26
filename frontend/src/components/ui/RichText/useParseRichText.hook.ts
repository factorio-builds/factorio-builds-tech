import { useMemo } from "react"
import { IParsedRichTextNode, parseRichText } from "../../../utils/rich-text"

export type { IParsedRichTextNode }

function useParseRichText(text?: string): IParsedRichTextNode[] {
  return useMemo(() => {
    if (!text) {
      return []
    }

    return parseRichText(text) ?? [{ type: "text", value: text }]
  }, [text])
}

export default useParseRichText
