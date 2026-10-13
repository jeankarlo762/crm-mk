import { describe, it, expect } from 'vitest'
import { safeHref } from './safeUrl'

describe('safeHref', () => {
  it('deixa passar http e https', () => {
    expect(safeHref('https://meet.google.com/abc')).toBe('https://meet.google.com/abc')
    expect(safeHref(' http://exemplo.com ')).toBe('http://exemplo.com/')
  })

  it('bloqueia javascript:, data:, file: e variações de maiúsculas/espaços', () => {
    for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', '  javascript:alert(1)', 'data:text/html,<script>1</script>', 'file:///etc/passwd', 'vbscript:x']) {
      expect(safeHref(bad), bad).toBeUndefined()
    }
  })

  it('vazio, nulo ou texto sem esquema não gera link', () => {
    expect(safeHref(null)).toBeUndefined()
    expect(safeHref(undefined)).toBeUndefined()
    expect(safeHref('')).toBeUndefined()
    expect(safeHref('meet.google.com/abc')).toBeUndefined()
  })
})
