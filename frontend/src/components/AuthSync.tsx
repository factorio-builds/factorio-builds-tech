import { useEffect } from "react"
import { useAppDispatch } from "../redux/store"
import { fetchCurrentUser } from "../utils/auth"

/** Loads the logged in user from the session cookie into the redux store. */
function AuthSync(): null {
  const dispatch = useAppDispatch()

  useEffect(() => {
    let cancelled = false

    fetchCurrentUser()
      .then((user) => {
        if (cancelled || !user) return
        dispatch({ type: "SET_USER", payload: user })
      })
      .catch((err) => console.error("Failed to load the current user", err))

    return () => {
      cancelled = true
    }
  }, [dispatch])

  return null
}

export default AuthSync
