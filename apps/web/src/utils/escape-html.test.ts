import { escapeHtml } from './escape-html'

describe('escapeHtml', () => {
  it('escapes all five HTML-sensitive characters', () => {
    expect(escapeHtml(`& < > " '`)).toBe('&amp; &lt; &gt; &quot; &#39;')
  })

  it('neutralizes a script/attribute injection payload', () => {
    expect(escapeHtml('<img src=x onerror="alert(1)">')).toBe(
      '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;',
    )
  })

  it('leaves plain text untouched', () => {
    expect(escapeHtml('Câmara Fria 01')).toBe('Câmara Fria 01')
  })

  it('coerces numbers to their string form', () => {
    expect(escapeHtml(12.5)).toBe('12.5')
  })
})
