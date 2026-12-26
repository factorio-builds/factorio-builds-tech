import { shrinkImage } from "../shrink-image"

const photo = new File(["a large photo"], "my.photo.png", { type: "image/png" })
const size = (width: number, height: number) =>
  ({ width, height }) as HTMLImageElement

function stubCanvas(blob: Blob | null) {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
  } as never)
  return vi
    .spyOn(HTMLCanvasElement.prototype, "toBlob")
    .mockImplementation((callback) => callback(blob))
}

const small = new Blob(["small"], { type: "image/jpeg" })

it("shrinks a large image", async () => {
  stubCanvas(small)
  const file = await shrinkImage(photo, size(1000, 4000))
  expect(file).toMatchObject({ name: "my.photo.jpg", type: "image/jpeg", size: 5 })
})

it.each([
  ["small enough", photo, size(1600, 1600)],
  [
    "a GIF, which can be animated",
    new File(["a large photo"], "a.gif", { type: "image/gif" }),
    size(4000, 4000),
  ],
])("keeps an image that is %s", async (_, file, image) => {
  const toBlob = stubCanvas(small)
  expect(await shrinkImage(file, image)).toBe(file)
  expect(toBlob).not.toHaveBeenCalled()
})

it.each([
  ["the browser can't encode it", null],
  ["the copy isn't smaller", new Blob(["x".repeat(100)])],
])("keeps the image when %s", async (_, blob) => {
  stubCanvas(blob)
  expect(await shrinkImage(photo, size(4000, 4000))).toBe(photo)
})

it("keeps the image when the browser runs out of memory", async () => {
  stubCanvas(small).mockImplementation(() => {
    throw new RangeError("out of memory")
  })
  expect(await shrinkImage(photo, size(4000, 4000))).toBe(photo)
})
