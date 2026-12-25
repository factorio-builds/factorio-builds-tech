import {
  format,
  formatDistanceToNow,
  parseISO,
  isYesterday,
  differenceInHours,
} from "date-fns"

const FORMAT = "yyyy-MM-dd h:mm a"

export const formatDate = (isoString: string): string => {
  return format(parseISO(isoString), `${FORMAT} O`)
}

export const formatDateUtc = (isoString: string): string => {
  const date = parseISO(isoString)
  // date-fns only formats in the local zone, so move the date by its offset
  const moved = date.getTime() + date.getTimezoneOffset() * 60_000
  return `${format(moved, FORMAT)} GMT+0`
}

export const formatSince = (isoString: string): string => {
  return formatDistanceToNow(parseISO(isoString), { addSuffix: true })
}

export const formatDateHuman = (isoString: string): string => {
  const iso = parseISO(isoString)

  if (differenceInHours(new Date(), iso) < 24) {
    return `${differenceInHours(new Date(), iso)} hours ago`
  }

  if (isYesterday(iso)) {
    return "yesterday"
  }

  return format(iso, `${FORMAT} O`)
}
