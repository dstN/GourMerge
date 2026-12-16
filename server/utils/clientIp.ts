/**
 * The client address for rate limiting, taken from X-Forwarded-For.
 *
 * X-Forwarded-For is built left to right: every proxy appends the address it received the
 * request from. Whatever the caller sends in the header therefore ends up on the LEFT, and
 * only the entries our own proxies appended, on the right, are facts. Reading the first
 * entry (as this code used to) lets a caller pick a fresh rate-limit bucket per request.
 *
 * So: walk from the right and take the first address that is not a loopback or private
 * one. On this hosting (nginx -> Apache -> Passenger) nginx appends the real peer; if a
 * later hop appends 127.0.0.1 as well, it is skipped. Nothing a client sends can move
 * that entry, it can only add entries further left.
 *
 * IPv6 addresses are reduced to their /64, since one customer line usually owns a whole
 * /64 and could otherwise rotate through it.
 */
const PRIVATE_V4 =
  /^(?:0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/

function clean(raw: string): string | null {
  let ip = raw.trim().toLowerCase()
  if (ip.startsWith('[')) ip = ip.slice(1, ip.indexOf(']') === -1 ? undefined : ip.indexOf(']'))
  if (ip.startsWith('::ffff:') && ip.includes('.')) ip = ip.slice(7)
  // "1.2.3.4:5678": drop the port
  if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(ip)) ip = ip.slice(0, ip.lastIndexOf(':'))
  if (ip.length === 0 || ip.length > 45) return null
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip)) return ip
  if (ip.includes(':') && /^[0-9a-f:]+$/.test(ip)) return ip
  return null
}

function isPrivate(ip: string): boolean {
  if (ip.includes('.')) return PRIVATE_V4.test(ip)
  return ip === '::1' || ip === '::' || /^f[cd]/.test(ip) || /^fe[89ab]/.test(ip)
}

function bucket(ip: string): string {
  if (!ip.includes(':')) return ip
  const [head = '', tail] = ip.split('::')
  const h = head ? head.split(':') : []
  const t = tail ? tail.split(':') : []
  const groups = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t]
  return (
    groups
      .slice(0, 4)
      .map((g) => g.replace(/^0+(?=.)/, ''))
      .join(':') + '::/64'
  )
}

/**
 * @param forwardedFor the X-Forwarded-For header value, if any
 * @param fallback     used when the header holds no usable address (X-Real-IP, socket address)
 */
export function pickClientIp(forwardedFor: string | null | undefined, fallback?: string | null): string {
  const hops = (forwardedFor ?? '')
    .split(',')
    .map(clean)
    .filter((h): h is string => h !== null)
  for (let i = hops.length - 1; i >= 0; i--) {
    const hop = hops[i]!
    if (!isPrivate(hop)) return bucket(hop)
  }
  const last = hops[hops.length - 1] ?? clean(fallback ?? '')
  return last ? bucket(last) : 'unknown'
}
