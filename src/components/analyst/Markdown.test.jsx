import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import Markdown from './Markdown'

describe('Markdown', () => {
  afterEach(cleanup)

  it('renders a numbered list, bold labels and a closing paragraph as separate blocks', () => {
    const { container } = render(<Markdown text={'Here are the results:\n\n1. **Bhagya** — 30.5\n2. **Laxmi** — 20\n\nThe chart and table below show the full breakdown.'} />)
    expect(container.querySelectorAll('ol > li')).toHaveLength(2)
    expect(container.querySelector('ol li strong').textContent).toBe('Bhagya')
    expect(container.querySelectorAll('p')).toHaveLength(2)
  })

  it('renders bullets and keeps single line breaks inside a paragraph', () => {
    const { container } = render(<Markdown text={'- **Open:** 1,500\n- **Cleared:** 500\n\nLine one\nLine two'} />)
    expect(container.querySelectorAll('ul > li')).toHaveLength(2)
    expect(container.querySelectorAll('p br')).toHaveLength(1)
  })

  it('never turns model text into HTML', () => {
    const { container } = render(<Markdown text={'<img src=x onerror=alert(1)> **ok**'} />)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('ok').tagName).toBe('STRONG')
  })
})
