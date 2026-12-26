import { render, screen } from "@testing-library/react"
import MarkdownEditor from "../markdown-editor.component"

describe("<MarkdownEditor />", () => {
  it("doesn't load a stylesheet for the icons of the toolbar", () => {
    render(<MarkdownEditor id="description" value="" onChange={() => {}} />)

    expect(screen.getByRole("button", { name: "Bold" })).toBeInTheDocument()
    expect(document.querySelector("link")).toBeNull()
  })
})
