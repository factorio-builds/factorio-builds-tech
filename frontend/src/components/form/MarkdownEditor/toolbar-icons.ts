/**
 * The icons of the toolbar by the name of their button in EasyMDE, each an SVG path that is drawn
 * as a line on a grid of 16 by 16.
 */
export const toolbarIcons = {
  bold: "M4 2.5h4.5a2.75 2.75 0 0 1 0 5.5H4zM4 8h5.5a2.75 2.75 0 0 1 0 5.5H4zM5.25 2.5v11",
  italic: "M7 2.5h5M4 13.5h5M9.5 2.5l-3 11",
  heading: "M3.5 2.5v11M12.5 2.5v11M3.5 8h9",
  quote: "M6 3.5C3.5 4.5 2.5 6 2.5 8.5v3.5H6V8.5H2.5M13 3.5c-2.5 1-3.5 2.5-3.5 5v3.5H13V8.5H9.5",
  code: "M4.5 4.5L1 8l3.5 3.5M11.5 4.5L15 8l-3.5 3.5M9 3L7 13",
  "unordered-list":
    "M1.75 3h1v1h-1zM1.75 7.5h1v1h-1zM1.75 12h1v1h-1zM6.5 3.5h8M6.5 8h8M6.5 12.5h8",
  "ordered-list":
    "M1.5 2.5L3 2v4M1.5 10.5c0-1.75 2.5-1.75 2.5 0 0 1.25-2.5 2-2.5 3.5H4M7.5 3.5h7M7.5 8h7M7.5 12.5h7",
  link: "M6.5 9.5a3 3 0 0 0 4.25 0L13.25 7A3 3 0 0 0 9 2.75l-1 1M9.5 6.5a3 3 0 0 0-4.25 0L2.75 9A3 3 0 0 0 7 13.25l1-1",
  image: "M1.5 3h13v10h-13zM1.5 11L5.5 7l4 4 2-2 3 3M10.5 6h0",
  preview:
    "M1 8c1.5-3 4-4.5 7-4.5S13.5 5 15 8c-1.5 3-4 4.5-7 4.5S2.5 11 1 8zM8 6.5a1.5 1.5 0 0 1 0 3 1.5 1.5 0 0 1 0-3z",
  guide:
    "M8 1.5a6.5 6.5 0 0 1 0 13 6.5 6.5 0 0 1 0-13zM6 6.25a2 2 0 1 1 3 1.75c-.75.4-1 .75-1 1.25M8 11.75h0",
}

export function toolbarIconUrl(path: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="${path}" fill="none" stroke="#000" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>`

  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}
