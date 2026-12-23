// Passes as long as the assertion fails, and fails once the bug is fixed. Unlike
// `it.fails`, it does not accept a failure in the steps before the assertion.
export async function knownBug(
  cause: string,
  assertion: () => unknown
): Promise<void> {
  try {
    await assertion()
  } catch {
    return
  }
  throw new Error(`Fixed, so remove knownBug() around the assertion: ${cause}`)
}
