import { describe, it, expect } from 'vitest'
import { httpUrl } from './validation'

describe('httpUrl: só aceita links http(s)', () => {
  const schema = httpUrl()

  it('aceita http e https', () => {
    expect(schema.parse('https://meet.google.com/abc-defg-hij')).toBe('https://meet.google.com/abc-defg-hij')
    expect(schema.parse('  http://exemplo.com/x ')).toBe('http://exemplo.com/x')
  })

  it('recusa esquemas perigosos que o url() do zod deixaria passar', () => {
    for (const bad of ['javascript:alert(document.cookie)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>alert(1)</script>', 'file:///etc/passwd', 'ftp://x.com/a', 'vbscript:msgbox(1)']) {
      expect(schema.safeParse(bad).success, bad).toBe(false)
    }
  })

  it('recusa texto que não é link e links acima do limite', () => {
    expect(schema.safeParse('meet.google.com/abc').success).toBe(false)
    expect(schema.safeParse('').success).toBe(false)
    expect(schema.safeParse('https://x.com/' + 'a'.repeat(600)).success).toBe(false)
  })
})
