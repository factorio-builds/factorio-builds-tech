import React, { useCallback, useState } from "react"
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import cx from "classnames"
import { useAppSelector } from "../../../redux/store"
import { IBuildWithoutString, IFollowerCount } from "../../../types/models"
import { http, HttpError } from "../../../utils/http"
import { IButtonProps } from "../Button/button.component"
import * as S from "./favorite-button.styles"

interface IFavoriteButtonProps extends IButtonProps {
  build: IBuildWithoutString
}

interface ISavedFavorite {
  isFavorite: boolean
  count: number
  // the data that was on the page when the count was saved
  build: IBuildWithoutString
}

const FavoriteButton: React.FC<IFavoriteButtonProps> = ({
  build,
  ...restProps
}) => {
  const links = build._links

  const accessToken = useAppSelector((state) => state.auth?.user?.accessToken)
  const { href } = links.followers

  // Pages are loaded without the user, so only the answer to a click tells
  // whether this is a favorite. It's kept for when the user comes back.
  const queryClient = useQueryClient()
  const queryKey = ["favorite", href]
  const { data: saved } = useQuery<ISavedFavorite>({
    queryKey,
    queryFn: skipToken,
    gcTime: Infinity,
    // would replace `build` by an older, equal object
    structuralSharing: false,
  })
  const [answeredCount, setAnsweredCount] = useState<number>()

  const isFavorite = saved?.isFavorite ?? Boolean(links.remove_favorite)
  const count =
    answeredCount ??
    // a build that was loaded again has the newer count
    (saved?.build === build ? saved.count : links.followers.count)

  const mutation = useMutation({
    mutationFn: async (nextFavorite: boolean) => {
      const verb = nextFavorite ? http.put : http.delete
      const res = await verb<IFollowerCount | undefined>(href, { accessToken })
      return {
        isFavorite: nextFavorite,
        // an older API answers without the count
        count: res.data?.count ?? count + (nextFavorite ? 1 : -1),
      }
    },
    // Without an answer, the favorite may have been saved or not. Both requests
    // can be repeated safely.
    retry: (failures, error) => !(error instanceof HttpError) && failures < 3,
    // a repeated request must not overtake a later click
    scope: { id: href },
    onSuccess: (answer) => {
      queryClient.setQueryData<ISavedFavorite>(queryKey, { ...answer, build })
      setAnsweredCount(answer.count)
    },
  })

  const toggle = useCallback(() => {
    if (!mutation.isPending) mutation.mutate(!isFavorite)
  }, [mutation, isFavorite])

  return (
    <S.FavoriteButtonWrapper
      onClick={accessToken ? toggle : undefined}
      className={cx({
        "is-error": mutation.isError,
        "is-clickable": Boolean(accessToken),
      })}
      counter={count}
      {...restProps}
    >
      {isFavorite ? "Unfavorite" : "Favorite"}
      {mutation.isPending && "..."}
    </S.FavoriteButtonWrapper>
  )
}

export default FavoriteButton
