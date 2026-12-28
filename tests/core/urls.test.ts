import { describe, expect, it } from 'vitest'
import { hostOf } from '../../src/core/urls.ts'

describe('hostOf', () => {
  it.each([
    ['https://example.com:8080/page', 'example.com:8080'],
    ['chrome://settings/', 'settings'],
    ['file:///home/me/a.pdf', ''],
    ['not an address', ''],
  ])('%s is on "%s"', (url, host) => expect(hostOf(url)).toBe(host))
})
