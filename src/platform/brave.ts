/** Only Brave has containers; elsewhere there's no need to look for them. */
export function isBrave(): boolean {
  return 'brave' in navigator
}
