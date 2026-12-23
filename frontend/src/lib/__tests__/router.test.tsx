import { screen } from "@testing-library/react"
import { renderWithProviders } from "../../test/renderWithProviders"
import { useRouter } from "../router"

function Probe() {
  const router = useRouter()
  return (
    <>
      <output>{JSON.stringify(router.query)}</output>
      <p>{router.pathname}</p>
      <button onClick={() => router.push("/bob/builds")}>push</button>
      <button onClick={() => router.replace("/carol/builds")}>replace</button>
    </>
  )
}

describe("useRouter", () => {
  it("merges the route params and the search params", async () => {
    await renderWithProviders(<Probe />, {
      path: "/$user/builds",
      url: "/alice/builds?tab=x&tag=a&tag=b&tag=c",
    })

    expect(JSON.parse(screen.getByRole("status").textContent!)).toMatchObject({
      user: "alice",
      tab: "x",
    })
    expect(screen.getByText("/alice/builds")).toBeInTheDocument()
  })

  it("navigates with push and replace", async () => {
    const { user, currentUrl } = await renderWithProviders(<Probe />, {
      path: "/$user/builds",
      url: "/alice/builds",
    })

    await user.click(screen.getByRole("button", { name: "push" }))
    expect(await screen.findByText("/bob/builds")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "replace" }))
    expect(await screen.findByText("/carol/builds")).toBeInTheDocument()
    expect(currentUrl()).toBe("/carol/builds")
  })
})
