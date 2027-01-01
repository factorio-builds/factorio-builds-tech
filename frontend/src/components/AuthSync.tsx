import { useEffect } from "react"
import { useQuery } from "@tanstack/react-query"
import { useAppDispatch } from "../redux/store"
import { fetchCurrentUser } from "../utils/auth"
import { retryUntilAnswered } from "../utils/retry"

/** Loads the logged in user from the session cookie into the redux store. */
function AuthSync(): null {
  const dispatch = useAppDispatch()
  const { data: user, failureReason } = useQuery({
    queryKey: ["currentUser"],
    queryFn: fetchCurrentUser,
    staleTime: Infinity,
    refetchOnReconnect: false,
    ...retryUntilAnswered,
  })

  useEffect(() => {
    if (user) dispatch({ type: "SET_USER", payload: user })
  }, [dispatch, user])

  useEffect(() => {
    if (failureReason) {
      console.error("Failed to load the current user", failureReason)
    }
  }, [failureReason])

  return null
}

export default AuthSync
