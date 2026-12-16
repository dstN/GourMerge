import { describe, expect, it } from 'vitest'
import { pickClientIp } from '~~/server/utils/clientIp'

describe('pickClientIp', () => {
  it('takes the address the proxy appended, not the one the caller sent', () => {
    expect(pickClientIp('198.51.100.7, 203.0.113.9')).toBe('203.0.113.9')
    expect(pickClientIp('1.1.1.1, 2.2.2.2, 203.0.113.9')).toBe('203.0.113.9')
  })

  it('gives every spoofed variant of one client the same key', () => {
    const keys = ['9.9.9.1', '9.9.9.2', 'junk', ''].map((spoof) => pickClientIp(`${spoof}, 203.0.113.9`))
    expect(new Set(keys).size).toBe(1)
  })

  it('skips loopback and private hops appended after the client', () => {
    expect(pickClientIp('198.51.100.7, 203.0.113.9, 127.0.0.1')).toBe('203.0.113.9')
    expect(pickClientIp('203.0.113.9, 10.0.0.2, ::1')).toBe('203.0.113.9')
  })

  it('reads a single entry as is', () => {
    expect(pickClientIp('203.0.113.9')).toBe('203.0.113.9')
  })

  it('reduces IPv6 to its /64', () => {
    expect(pickClientIp('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2::/64')
    expect(pickClientIp('2001:db8:1:2::1')).toBe('2001:db8:1:2::/64')
    expect(pickClientIp('2001:0db8::1')).toBe('2001:db8:0:0::/64')
  })

  it('unwraps IPv4-mapped addresses, brackets and ports', () => {
    expect(pickClientIp('::ffff:203.0.113.9')).toBe('203.0.113.9')
    expect(pickClientIp('203.0.113.9:4711')).toBe('203.0.113.9')
    expect(pickClientIp('[2001:db8:1:2::1]')).toBe('2001:db8:1:2::/64')
  })

  it('falls back when the header is missing or only private', () => {
    expect(pickClientIp(undefined, '203.0.113.9')).toBe('203.0.113.9')
    expect(pickClientIp('127.0.0.1')).toBe('127.0.0.1')
    expect(pickClientIp(undefined)).toBe('unknown')
    expect(pickClientIp('not-an-ip')).toBe('unknown')
  })
})
