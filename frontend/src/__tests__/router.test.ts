import { getRouter } from "../router"

describe("getRouter", () => {
  it("hands the data that the server fetched to the browser", async () => {
    const server = getRouter()
    server.options.context.queryClient.setQueryData(["builds"], ["Solar field"])
    const sent = JSON.parse(JSON.stringify(await server.options.dehydrate?.()))

    const browser = getRouter()
    await browser.options.hydrate?.(sent)

    expect(
      browser.options.context.queryClient.getQueryData(["builds"])
    ).toEqual(["Solar field"])
  })
})
