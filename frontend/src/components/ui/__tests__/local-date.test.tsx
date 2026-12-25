import { render, screen } from "@testing-library/react"
import { renderToString } from "react-dom/server"
import { formatDate } from "../../../utils/date"
import LocalDate from "../LocalDate"

const { TZ } = process.env
afterEach(() => {
  process.env.TZ = TZ ?? ""
})

describe("LocalDate", () => {
  it("hydrates in another time zone than the server's, then shows the local time", () => {
    const element = <LocalDate date="2021-01-01T02:05:00Z" />
    const error = vi.spyOn(console, "error")
    const container = document.body.appendChild(document.createElement("div"))

    process.env.TZ = "Asia/Tokyo"
    container.innerHTML = renderToString(element)
    expect(container).toHaveTextContent("2021-01-01 2:05 AM GMT+0")

    process.env.TZ = "America/New_York"
    render(element, { container, hydrate: true })
    expect(screen.getByText("2020-12-31 9:05 PM GMT-5")).toBeInTheDocument()
    expect(error).not.toHaveBeenCalled()
  })

  it("writes minutes with two digits", () => {
    expect(formatDate("2021-01-01T02:05:00Z")).toMatch(/:05 /)
  })
})
