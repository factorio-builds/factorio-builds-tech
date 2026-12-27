import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import Dropdown from "../Dropdown"

describe("Dropdown", () => {
  it.each(["click", "keyboard"])("runs an action once by %s", async (how) => {
    const action = vi.fn()
    const user = userEvent.setup()
    render(<Dropdown links={[{ action, body: <>log off</> }]}>alice</Dropdown>)

    if (how === "click") {
      await user.click(screen.getByRole("button", { name: "alice" }))
      await user.click(screen.getByRole("menuitem", { name: "log off" }))
    } else {
      await user.tab()
      await user.keyboard("{Enter}")
      await user.keyboard("{Enter}")
    }

    expect(action).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole("menu")).not.toBeInTheDocument()
  })
})
