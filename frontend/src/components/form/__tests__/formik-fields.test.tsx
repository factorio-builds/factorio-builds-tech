import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Field, Form, Formik } from "formik"
import Input from "../FormikInputWrapper"

function renderField(field: object, initial: unknown, validate?: () => object) {
  const onSubmit = vi.fn()
  render(
    <Formik
      initialValues={{ value: initial }}
      onSubmit={(values) => onSubmit(values.value)}
      validate={validate}
    >
      <Form>
        <Field name="value" label="Value" component={Input} {...field} />
        <button>save</button>
      </Form>
    </Formik>
  )
  const user = userEvent.setup()
  const save = async () => {
    await user.click(screen.getByRole("button", { name: "save" }))
    return onSubmit.mock.lastCall?.[0]
  }
  return { user, save }
}

describe("FormikInputWrapper", () => {
  it.each(["text", "textarea"])("edits a %s", async (type) => {
    const { user, save } = renderField({ type }, "a")

    await user.type(screen.getByLabelText("Value (optional)"), "bc")

    expect(await save()).toBe("abc")
  })

  it("does not call a required field optional", () => {
    renderField({ required: true }, "")

    expect(screen.queryByText("(optional)")).not.toBeInTheDocument()
  })

  it("shows the error once the field was touched", async () => {
    const { user } = renderField({}, "", () => ({ value: "Wrong!" }))
    expect(screen.queryByText("Wrong!")).not.toBeInTheDocument()

    await user.type(screen.getByRole("textbox"), "a")

    expect(await screen.findByText("Wrong!")).toBeInTheDocument()
  })

  it("shows the positive feedback of a valid field", async () => {
    const { user } = renderField({ validFeedback: "Looks good" }, "")

    await user.type(screen.getByRole("textbox"), "a")

    expect(await screen.findByText("Looks good")).toBeInTheDocument()
  })

  it("checks and unchecks a single checkbox", async () => {
    const { user, save } = renderField({ type: "checkbox" }, false)

    await user.click(screen.getByRole("checkbox"))
    expect(await save()).toBe(true)

    await user.click(screen.getByRole("checkbox"))
    expect(await save()).toBe(false)
  })

  it("adds a checkbox to a list and removes it", async () => {
    const { user, save } = renderField({ type: "checkbox", value: "b" }, ["a"])

    await user.click(screen.getByRole("checkbox"))
    expect(await save()).toEqual(["a", "b"])

    await user.click(screen.getByRole("checkbox"))
    expect(await save()).toEqual(["a"])
  })

  it("picks an option", async () => {
    const options = [
      { value: "1", label: "One" },
      { value: "2", label: "Two" },
    ]
    const { user, save } = renderField({ type: "select", options }, "1")
    expect(screen.getByText("One")).toBeInTheDocument()

    await user.click(screen.getByRole("combobox"))
    await user.click(screen.getByText("Two"))

    expect(await save()).toBe("2")
  })
})
