import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

test('site fields and menus share dropdowns, including in non-prayer forms', () => {
  for (const dir of ['components', 'pages']) {
    const root = new URL('../' + dir + '/', import.meta.url)
    for (const file of readdirSync(root, { recursive: true }).filter(path => path.endsWith('.vue'))) {
      const component = readFileSync(new URL(file, root), 'utf8')
      if (file === 'app/AppSelect.vue') {
        const selects = component.match(/<select\b[^>]*>/g)
        assert.equal(selects?.length, 1)
        assert.match(selects[0], /\bhidden\b/)
      }
      else assert.doesNotMatch(component, /<(?:select|datalist)\b/, file)
      for (const popup of component.match(/<[^<>]+(?:role="(?:listbox|menu)"|popover="manual")[^<>]*>/g) ?? []) {
        assert.match(component, /class="[^"]*\bapp-dropdown__panel\b/, file + ': ' + popup)
        assert.match(component, /mountDropdown\(/, file)
      }
      assert.doesNotMatch(component, /<details\b[^>]*class="[^"]*menu/, file)
    }
  }
})
