/** Carries a search between the overview and the saved page, in the address. */
export function searchParam(query: string): string {
  return query.trim() && `?search=${encodeURIComponent(query)}`
}

export function searchFrom({ search }: Location): string {
  return new URLSearchParams(search).get('search') ?? ''
}
