import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { FormikProps } from "formik"
import pako from "pako"
import { Provider } from "react-redux"
import { makeStore } from "../../../../redux/store"
import { IFormValues } from "../build-form-page.d"
import Step1 from "../step-1.component"

function encode(value: unknown): string {
  const bytes = pako.deflate(new TextEncoder().encode(JSON.stringify(value)))
  return `0${btoa(String.fromCharCode(...bytes))}`
}

function paste(value: unknown) {
  render(
    <Provider store={makeStore()}>
      <QueryClientProvider client={new QueryClient()}>
        <Step1
          formikProps={{} as FormikProps<IFormValues>}
          goToNextStep={() => undefined}
        />
      </QueryClientProvider>
    </Provider>
  )
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: encode(value) },
  })
}

const continueButton = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: "Continue" })

describe("Step1", () => {
  afterEach(cleanup)

  it.each(["upgrade_planner", "deconstruction_planner"])(
    "explains that a %s can't be published",
    (type) => {
      paste({ [type]: { item: type, settings: {} } })

      expect(screen.getByRole("alert").textContent).toMatch(/not planners/)
      expect(continueButton().disabled).toEqual(true)
    }
  )

  it("accepts a blueprint", () => {
    paste({ blueprint: { item: "blueprint", label: "Test", entities: [] } })

    expect(screen.queryByRole("alert")).toEqual(null)
    expect(continueButton().disabled).toEqual(false)
  })
})
