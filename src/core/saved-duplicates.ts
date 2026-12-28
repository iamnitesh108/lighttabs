import type { SavedSession } from './sessions.ts'

/** The addresses saved more than once, with how many times. */
export function savedMoreThanOnce(
  sessions: readonly SavedSession[],
): Map<string, number> {
  const counts = new Map<string, number>()
  for (const { tabs } of sessions)
    for (const { url } of tabs) counts.set(url, (counts.get(url) ?? 0) + 1)
  return new Map([...counts].filter(([, count]) => count > 1))
}
