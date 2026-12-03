// @vitest-environment happy-dom
import { it, expect } from 'vitest'
it('examples/counter works end to end', async () => {
  document.body.innerHTML = '<div id="app"></div>'
  await import('../../../examples/counter/main')
  const app = document.getElementById('app')!
  const btn = app.querySelector('button')!
  btn.click(); btn.click()
  const input = app.querySelector('input')!
  input.value = 'milk'; input.dispatchEvent(new Event('input'))
  app.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  expect(app.textContent).toContain('Clicked 2 times')
  expect(app.textContent).toContain('Double: 4')
  expect(app.querySelectorAll('li').length).toBe(1)
  expect(app.textContent).toContain('milk')
  expect(app.textContent).not.toContain('Nothing to do.')
  expect(input.value).toBe('')
})
