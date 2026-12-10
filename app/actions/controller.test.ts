import { testDatabase } from "../test/dependencies.ts";
import * as assert from 'remix/assert'
import { describe, it } from 'remix/test'

import { createAppRouter } from '../router.ts'
import { routes } from '../routes.ts'

describe('root controller', () => {
  it('GET / returns the home page', async () => {
    let router = createAppRouter({ db: await testDatabase(), sessionSecret: 'test-only-session-secret', config: { appEnv: 'test' }, waitUntil() {} })
    let response = await router.fetch(new URL(routes.home.href(), 'http://localhost'))

    assert.equal(response.status, 200)
    assert.match(response.headers.get('Content-Type') ?? '', /text\/html/)
    assert.match(await response.text(), /<html[\s>]/)
  })

  it('puts the header preferences in a script-free menu that phones open with a button', async () => {
    let router = createAppRouter({ db: await testDatabase(), sessionSecret: 'test-only-session-secret', config: { appEnv: 'test' }, waitUntil() {} })
    let page = async (language: string) =>
      (await router.fetch(new URL(routes.home.href(), 'http://localhost'), { headers: { 'Accept-Language': language } })).text()
    let html = await page('en')
    let header = html.slice(html.indexOf('<header class="app-shell"'), html.indexOf('</header>'))
    // The browser opens it: the button names the popover. preferences.js only closes it.
    let toggle = header.match(/<button[^>]*class="menu-toggle"[^>]*>/)?.[0] ?? ''
    assert.match(toggle, /type="button"/)
    assert.match(toggle, /popovertarget="site-menu"/)
    assert.match(toggle, /aria-label="Menu"/)
    let panel = header.match(/<div id="site-menu"[^>]*>/)?.[0] ?? ''
    assert.match(panel, /popover="auto"/)
    assert.match(panel, /class="shell-preferences"/)
    assert.ok(!header.includes('<script'))
    // Each control is in the page once, inside the menu, as a plain form named by a visible label.
    let menu = header.slice(header.indexOf('id="site-menu"'))
    assert.equal((html.match(/name="appearance"/g) ?? []).length, 2)
    assert.equal((html.match(/name="locale"/g) ?? []).length, 2)
    assert.match(menu, /<form[^>]*aria-labelledby="appearance-label"/)
    assert.match(menu, /<span id="appearance-label"[^>]*>Appearance<\/span>/)
    assert.match(menu, /<form[^>]*aria-labelledby="locale-label"/)
    assert.match(menu, /<span id="locale-label"[^>]*>Language<\/span>/)
    assert.match(await page('ar'), /aria-label="القائمة"/)
  })

  it('shows the example notes in the page language only', async () => {
    let router = createAppRouter({ db: await testDatabase(), sessionSecret: 'test-only-session-secret', config: { appEnv: 'test' }, waitUntil() {} })
    let notes = async (language: string) => {
      let response = await router.fetch(new URL(routes.home.href(), 'http://localhost'), { headers: { 'Accept-Language': language } })
      let html = await response.text()
      return [...html.matchAll(/class="note-body"[^>]*>([^<]*)</g)].map((match) => match[1].trim())
    }
    let english = await notes('en')
    let arabic = await notes('ar')
    assert.equal(english.length, 4)
    assert.equal(arabic.length, 4)
    assert.ok(english.every((note) => !/[\u0600-\u06FF]/.test(note)))
    assert.ok(arabic.every((note) => /[\u0600-\u06FF]/.test(note) && !/[A-Za-z]/.test(note)))
  })

  it('translates the example action on the home page', async () => {
    let router = createAppRouter({ db: await testDatabase(), sessionSecret: 'test-only-session-secret', config: { appEnv: 'test' }, waitUntil() {} })
    let page = async (language: string) =>
      (await router.fetch(new URL(routes.home.href(), 'http://localhost'), { headers: { 'Accept-Language': language } })).text()
    let arabic = await page('ar')
    assert.ok(arabic.includes('الاتفاق على قائمة واضحة للإصدار'))
    assert.ok(!arabic.includes('Agree on a clear release checklist'))
    assert.ok((await page('en')).includes('Agree on a clear release checklist'))
  })
})
