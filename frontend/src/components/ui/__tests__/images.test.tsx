import { useState } from "react"
import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import { renderWithProviders } from "../../../test/renderWithProviders"
import { stubImage } from "../../../test/stubImage"
import BuildImage from "../BuildImage"
import ImageUpload from "../ImageUpload"
import ItemIcon from "../ItemIcon"

const cover = { href: "/covers/1", width: 333, height: 200, size: 1 }

describe("BuildImage", () => {
  it("leaves the download to one lazy image", async () => {
    const { instances } = stubImage()

    const { container } = await renderWithProviders(
      <BuildImage image={cover} sizes="100vw" />
    )

    const image = container.querySelector("img")
    expect(image).toHaveAttribute("loading", "lazy")
    expect(image).toHaveAttribute("sizes", "100vw")
    expect(instances).toHaveLength(0)
  })

  it.each([
    { width: 333, widths: ["100w", "200w", "300w"] },
    { width: 200, widths: ["100w", "200w"] },
    { width: 64, widths: ["100w"] },
  ])("offers only $widths for a $width px image", async ({ width, widths }) => {
    const { container } = await renderWithProviders(
      <BuildImage image={{ ...cover, width }} sizes="400px" />
    )

    const sources = container.querySelector("img")!.srcset.split(", ")
    expect(sources.map((source) => source.split(" ")[1])).toEqual(widths)
    expect(sources[0]).toBe("/covers/1?width=100&format=jpg&quality=75 100w")
  })

  it("shows nothing when the image is missing, until another one is set", async () => {
    const NextCover = () => {
      const [id, setId] = useState(1)
      return (
        <>
          <button onClick={() => setId(id + 1)}>next</button>
          <BuildImage
            image={{ ...cover, href: `/covers/${id}` }}
            sizes="400px"
          />
        </>
      )
    }
    const { container, user } = await renderWithProviders(<NextCover />)

    fireEvent.error(container.querySelector("img")!)
    expect(container.querySelector("img")).toBeNull()

    await user.click(screen.getByRole("button", { name: "next" }))
    expect(container.querySelector("img")!.src).toContain("/covers/2")
  })

  it("tries a failed image again when the connection is back", async () => {
    const { container } = await renderWithProviders(
      <BuildImage image={cover} sizes="400px" />
    )
    fireEvent.error(container.querySelector("img")!)
    expect(container.querySelector("img")).toBeNull()

    fireEvent.online(window)

    expect(container.querySelector("img")).not.toBeNull()
  })

  it("tries a failed image again a few times, then gives up", async () => {
    const { container } = await renderWithProviders(
      <BuildImage image={cover} sizes="400px" />
    )
    const image = () => container.querySelector("img")
    vi.useFakeTimers()
    try {
      for (const seconds of [2, 10, 60]) {
        fireEvent.error(image()!)
        act(() => void vi.advanceTimersByTime(seconds * 1000 - 1))
        expect(image()).toBeNull()
        act(() => void vi.advanceTimersByTime(1))
        expect(image()).not.toBeNull()
      }

      fireEvent.error(image()!)
      act(() => void vi.advanceTimersByTime(3_600_000))
      expect(image()).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    { state: "failed before hydration", src: "/covers/1", images: 0 },
    { state: "waits to load", src: "", images: 1 },
  ])("renders $images images when it $state", async ({ src, images }) => {
    const { prototype } = HTMLImageElement
    vi.spyOn(prototype, "complete", "get").mockReturnValue(true)
    vi.spyOn(prototype, "currentSrc", "get").mockReturnValue(src)

    const { container } = await renderWithProviders(
      <BuildImage image={cover} sizes="400px" />
    )

    expect(container.querySelectorAll("img")).toHaveLength(images)
  })
})

describe("ItemIcon", () => {
  it("is lazy before it gets its source, which starts the download", async () => {
    const setAttribute = vi.spyOn(HTMLImageElement.prototype, "setAttribute")

    await renderWithProviders(<ItemIcon type="item" name="pipe" />)

    const names = setAttribute.mock.calls.map(([name]) => name)
    expect(names.filter((name) => ["loading", "src"].includes(name))).toEqual([
      "loading",
      "src",
    ])
  })
})

describe("ImageUpload", () => {
  const file = new File(["pixels"], "cover.png", { type: "image/png" })
  const props = { label: "Cover", imageFile: null, imageUrl: null }

  beforeEach(() => {
    URL.createObjectURL = () => "blob:preview"
  })

  it("shows a preview and reports the file with its size", async () => {
    stubImage({ width: 100, height: 200 })
    const onChange = vi.fn()
    const { user, container } = await renderWithProviders(
      <ImageUpload {...props} onChange={onChange} />
    )
    expect(screen.getByText("(click or drag image)")).toBeInTheDocument()

    await user.upload(
      container.querySelector<HTMLInputElement>("input[type=file]")!,
      file
    )

    expect(await screen.findByText("This looks perfect")).toBeInTheDocument()
    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "blob:preview"
    )
    expect(onChange).toHaveBeenCalledExactlyOnceWith({
      file,
      width: 100,
      height: 200,
    })
  })

  it("reports a smaller copy of a large image", async () => {
    stubImage({ width: 3840, height: 2160 })
    const drawImage = vi.fn()
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage,
    } as never)
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
      (callback, type) => callback(new Blob(["px"], { type }))
    )
    const onChange = vi.fn()
    const { user, container } = await renderWithProviders(
      <ImageUpload {...props} onChange={onChange} />
    )

    await user.upload(
      container.querySelector<HTMLInputElement>("input[type=file]")!,
      file
    )

    await waitFor(() => expect(onChange).toHaveBeenCalledOnce())
    const { file: sent } = onChange.mock.calls[0][0]
    expect(sent).toMatchObject({ name: "cover.jpg", type: "image/jpeg" })
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1600, 900)
  })

  it("suggests rotating a wide image", async () => {
    stubImage({ width: 400, height: 200 })
    const { user, container } = await renderWithProviders(
      <ImageUpload {...props} onChange={() => {}} />
    )

    await user.upload(
      container.querySelector<HTMLInputElement>("input[type=file]")!,
      file
    )

    expect(
      await screen.findByText("Consider rotating the image")
    ).toBeInTheDocument()
  })

  it("shows the file that was picked earlier", async () => {
    stubImage()
    await renderWithProviders(
      <ImageUpload {...props} imageFile={file} onChange={() => {}} />
    )

    expect(await screen.findByText("This looks perfect")).toBeInTheDocument()
  })
})
