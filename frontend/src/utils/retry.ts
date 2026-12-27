/**
 * For queries that a page can't do without. While there is no connection, the
 * request is sent again until it gets an answer. An error in the answer is final
 * after 3 more tries.
 */
export const retryUntilAnswered = {
  // fetch() throws a TypeError when it gets no answer
  retry: (failures: number, error: Error) =>
    error instanceof TypeError || failures < 3,
  retryDelay: (failures: number) => Math.min(1_000 * 2 ** failures, 8_000),
}
