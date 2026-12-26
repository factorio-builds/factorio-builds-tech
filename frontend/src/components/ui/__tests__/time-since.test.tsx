import { render } from "@testing-library/react"
import { renderToString } from "react-dom/server"
import TimeSince from "../TimeSince"

afterEach(() => vi.useRealTimers())

it("keeps the HTML of the server when time has passed since", () => {
  const element = <TimeSince date="2021-01-01T00:00:00Z" />
  const error = vi.spyOn(console, "error").mockImplementation(() => {})
  const container = document.body.appendChild(document.createElement("div"))
  vi.useFakeTimers()

  vi.setSystemTime("2021-01-01T00:05:00Z")
  container.innerHTML = renderToString(element)
  expect(container).toHaveTextContent("5 minutes ago")
  const fromServer = container.firstChild

  vi.setSystemTime("2021-01-01T00:06:00Z")
  render(element, { container, hydrate: true })
  expect(error).not.toHaveBeenCalled()
  expect(container.firstChild).toBe(fromServer)
})
