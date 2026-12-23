import { screen, waitFor } from "@testing-library/react"
import { renderWithProviders } from "../../../test/renderWithProviders"
import { stubImage } from "../../../test/stubImage"
import BuildImage from "../BuildImage"
import ImageUpload from "../ImageUpload"

afterEach(() => vi.unstubAllGlobals())

const cover = { href: "/covers/1", width: 300, height: 200, size: 1 }

describe("BuildImage", () => {
  it("loads the size that fits the rendered width", async () => {
    stubImage()
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private callback: ResizeObserverCallback) {}
        observe() {
          this.callback(
            [{ contentRect: { width: 250 } } as ResizeObserverEntry],
            this as never
          )
        }
        disconnect() {}
      }
    )

    const { container } = await renderWithProviders(<BuildImage image={cover} />)
    const image = container.querySelector("img")!

    await waitFor(() => expect(image.sizes).toBe("300px"))
    expect(image.srcset).toContain(
      "/covers/1?width=300&format=jpg&quality=75 300w"
    )
  })

  it("shows nothing when the image is missing", async () => {
    stubImage({ outcome: "error" })

    const { container } = await renderWithProviders(<BuildImage image={cover} />)

    await waitFor(() => expect(container.querySelector("img")).toBeNull())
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
