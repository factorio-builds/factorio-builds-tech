import React from "react"
import ClientOnly from "../../../lib/ClientOnly"
import { formatDate, formatDateUtc } from "../../../utils/date"

interface ILocalDateProps {
  date: string
}

/**
 * A date in the time zone of the browser. The server doesn't know that zone, so
 * the page starts with UTC. If the two didn't match, React would throw away the
 * HTML of the server and render the whole page again.
 */
const LocalDate: React.FC<ILocalDateProps> = ({ date }) => (
  <ClientOnly fallback={formatDateUtc(date)}>{formatDate(date)}</ClientOnly>
)

export default LocalDate
