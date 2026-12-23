import { IFullBuild } from "../../../../types/models"
import { IValidFormValues } from "../build-form-page.d"
import { createInitialValues, toPatchFormData } from "../build-form-page.helpers"

const build = {
  title: "title",
  slug: "slug",
  description: "description",
  tags: ["/belt/balancer"],
  latest_version: { type: "blueprint", hash: "abc" },
  _links: { cover: { href: "https://example.com/cover" } },
} as unknown as IFullBuild

const initialValues = () => createInitialValues(build) as IValidFormValues

const coverKeys = (formData: FormData) =>
  [...formData.keys()].filter((key) => key.startsWith("cover"))

describe("toPatchFormData", () => {
  it("doesn't touch the cover of a single blueprint when it wasn't changed", () => {
    const formData = toPatchFormData(initialValues())

    expect(coverKeys(formData)).toEqual([])
    expect(formData.get("title")).toEqual("title")
  })

  it("sends a newly uploaded cover", () => {
    const values = initialValues()
    values.cover.file = new File(["x"], "cover.png", { type: "image/png" })

    expect(coverKeys(toPatchFormData(values))).toContain("cover.file")
  })

  it("sends the hash when the rendered image was picked", () => {
    const values = initialValues()
    values.cover.type = "hash"

    expect(toPatchFormData(values).get("cover[hash]")).toEqual("abc")
  })
})
