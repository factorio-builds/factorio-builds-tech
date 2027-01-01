import { useMemo } from "react"
import { useAppSelector } from "../../../redux/store"
import { HttpError } from "../../../utils/http"
import * as S from "./form-error.styles"

interface IFormErrorProps {
  error: Error
  message?: string
}

const FormError = (props: IFormErrorProps): JSX.Element => {
  const wasLoggedIn = useAppSelector((s) => Boolean(s.auth?.user))
  const message = useMemo(() => {
    if (props.message) {
      return `Error: ${props.message}`
    }

    if (!(props.error instanceof HttpError)) {
      return "Error: could not reach the server. Nothing you entered is lost: check your connection and try again."
    }

    if (props.error.response.status === 401) {
      return wasLoggedIn
        ? "You're logged out. Log in again in another tab, then try here."
        : "You're logged out. Log in first."
    }

    return "Error: something unexpected happened."
  }, [props.error, props.message, wasLoggedIn])

  return <S.FormErrorWrapper>{message}</S.FormErrorWrapper>
}

export default FormError
