import { describe, expect, it } from 'vitest'
import { tabsBySite } from '../../src/core/by-site.ts'
import type { TabInfo } from '../../src/core/tab.ts'

function grouped(...urls: string[]) {
  const { sites, others } = tabsBySite(urls.map((url) => ({ url }) as TabInfo))
  return {
    sites: sites.map((s) => [s.site, ...s.tabs.map((t) => t.url)]),
    others: others.map((t) => t.url),
  }
}

describe('tabsBySite', () => {
  it('groups sites with several tabs, by name, similar addresses together', () => {
    expect(
      grouped(
        'https://b.com/x/2',
        'https://a.com/2',
        'https://www.b.com/',
        'http://a.com/1',
        'https://b.com/x/1',
      ).sites,
    ).toEqual([
      ['a.com', 'http://a.com/1', 'https://a.com/2'],
      ['b.com', 'https://b.com/x/1', 'https://b.com/x/2', 'https://www.b.com/'],
    ])
  })

  it('keeps subdomains apart: they are often different apps', () => {
    expect(
      grouped('https://mail.google.com/', 'https://docs.google.com/').sites,
    ).toEqual([])
  })

  it('puts single tabs after them by site, and browser pages last', () => {
    expect(
      grouped('chrome://settings/', 'https://b.com/', 'https://a.com/'),
    ).toEqual({
      sites: [],
      others: ['https://a.com/', 'https://b.com/', 'chrome://settings/'],
    })
  })
})
