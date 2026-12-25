import { useMemo } from "react"
import { HttpError } from "../../../utils/http"
import * as S from "./form-error.styles"

interface IFormErrorProps {
  error: Error
  message?: string
}

const FormError = (props: IFormErrorProps): JSX.Element => {
  const message = useMemo(() => {
    if (props.message) {
      return `Error: ${props.message}`
    }

    if (!(props.error instanceof HttpError)) {
      return "Error: could not reach the server. Nothing you entered is lost: check your connection and try again."
    }

    if (props.error.response.status === 401) {
      return "Error: unauthentified, please log in."
    }

    return "Error: something unexpected happened."
  }, [props.error, props.message])

  return <S.FormErrorWrapper>{message}</S.FormErrorWrapper>
}

export default FormError
