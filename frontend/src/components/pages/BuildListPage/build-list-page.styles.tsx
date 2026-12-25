import { styled } from "../../../design/stitches.config"

export const Results = styled("div", {
  "&[aria-busy=true]": {
    opacity: 0.5,
    // a fast answer comes before the list fades
    transition: "opacity 0.2s 0.15s",
  },
})

export const Notice = styled("div", {
  marginBottom: "20px",
})
