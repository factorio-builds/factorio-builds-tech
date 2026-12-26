import {
  createStartHandler,
  defaultStreamHandler,
} from "@tanstack/react-start/server"
import { getCssText } from "./design/stitches.config"
import { insertStitchesCss } from "./utils/stitches-css"

const handleRequest = createStartHandler(defaultStreamHandler)

// Stitches collects the styles of a component when it renders, and the <head>
// renders before the rest of the page. So the styles are filled in when the page
// has been rendered, but not sent yet.
export default {
  async fetch(...args: Parameters<typeof handleRequest>): Promise<Response> {
    return insertStitchesCss(await handleRequest(...args), getCssText)
  },
}
