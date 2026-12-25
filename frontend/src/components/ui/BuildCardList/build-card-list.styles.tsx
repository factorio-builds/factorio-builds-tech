import { styled } from "../../../design/stitches.config"

export const CARD_WIDTH = 300
export const COL_GUTTER = 16

// the server renders the list for 1 to this many columns
export const MAX_PRERENDERED_COLS = 6

const showOnlyWith = (colCount: number) => ({
  "&[data-cols]": { "--cols": colCount, display: "none" },
  [`&[data-cols~="${colCount}"]`]: { display: "block" },
})

// `data-cols` lists the column counts a prerendered column or item is shown
// with. It's gone once the list has been measured.
const prerendered = Array.from(
  { length: MAX_PRERENDERED_COLS - 1 },
  (_, i) => i + 2
).reduce<Record<string, object>>(
  (acc, colCount) => ({
    ...acc,
    [`@container (min-width: ${
      colCount * (CARD_WIDTH + COL_GUTTER) - COL_GUTTER
    }px)`]: showOnlyWith(colCount),
  }),
  showOnlyWith(1)
)

export const BuildCardListWrapper = styled("div")

export const Header = styled("div", {
  background: "#333642",
  margin: "0 -20px 20px",
  padding: "20px",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
})

export const Columns = styled("div", {
  display: "flex",
  flexWrap: "wrap",
  alignContent: "flex-start",
  gap: "var(--gutter)",
  containerType: "inline-size",
})

export const Column = styled("div", prerendered, {
  "--width": `calc(100% / var(--cols) - (var(--gutter) * (var(--cols) - 1) / var(--cols)))`,
  flex: "0 0 var(--width)",
  width: "var(--width)",
})

export const Item = styled("div", prerendered, {
  "& + &": {
    marginTop: "var(--gutter)",
  },
})
