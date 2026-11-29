'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const os = require('node:os')
const { pathToFileURL } = require('node:url')
const { JSDOM } = require('jsdom')
const { patch, transform, digest } = require('./patch-waline.cjs')
const manifest = require('../../patches/waline-security.json')

async function main() {
  const directory = path.dirname(require.resolve('@waline/client/package.json'))
  patch(directory)
  patch(directory) // Repeated installs must be idempotent.
  const dom = new JSDOM('', { url: 'https://waline.invalid' })
  global.window = dom.window
  global.document = dom.window.document
  global.Storage = dom.window.Storage
  global.localStorage = dom.window.localStorage
  const options = { emojiMap: { smile: 'https://waline.invalid/smile.png' }, highlighter: null, texRenderer: null }
  let assertions = 0
  function check(parse) {
    const attacks = [
      '<img src=x onerror="window.__xss=1">',
      '<svg onload="window.__xss=1"><script>alert(1)</script></svg>',
      '[click](javascript:alert%281%29)',
      '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
      '<form><input autofocus onfocus="alert(1)"></form><style>body{display:none}</style>',
      '<video autoplay style="position:fixed" onerror="alert(1)"></video>'
    ]
    for (const attack of attacks) {
      const container = document.createElement('div')
      container.innerHTML = parse(attack, options)
      assert.equal(container.querySelector('script,iframe,form,input,style'), null)
      for (const el of container.querySelectorAll('*')) {
        for (const attr of el.attributes) {
          assert(!/^on/i.test(attr.name))
          assert(!['style', 'autoplay'].includes(attr.name))
          if (['href', 'src', 'xlink:href'].includes(attr.name)) assert(!/^\s*javascript:/i.test(attr.value))
        }
      }
      assertions++
    }
    const normal = parse('**bold**\n\n[link](https://example.com)\n\n![image](https://example.com/a.png)\n\n:smile:\n\n```js\nconst x = 1\n```', options)
    const container = document.createElement('div')
    container.innerHTML = normal
    assert.equal(container.querySelector('strong').textContent, 'bold')
    assert.equal(container.querySelector('a').href, 'https://example.com/')
    assert.equal(container.querySelectorAll('img').length, 2)
    assert(container.querySelector('img.wl-emoji'))
    assert(container.querySelector('pre code').textContent.includes('const x = 1'))
    const highlighted = parse('```js\nx\n```', { ...options, highlighter: () => '<span class="hljs-keyword">x</span><img src=x onerror="alert(1)">' })
    container.innerHTML = highlighted
    assert(container.querySelector('.hljs-keyword'))
    assert.equal(container.querySelector('[onerror]'), null)
    assertions += 2
  }
  for (const entry of manifest.files) {
    const file = path.join(directory, entry.path)
    const source = fs.readFileSync(file, 'utf8')
    assert.equal(digest(source), entry.patched)
    const name = source.match(/([\w$]+)=\(e,\{emojiMap:t,highlighter:n,texRenderer:r\}\)=>/)[1]
    if (file.endsWith('.umd.js')) {
      const instrumented = source.replace(/return __walineSanitizeHtml\(i\.parse\(\w+\(e,t\)\)\)\}/,
        match => match + `,__walineSmoke=(globalThis.__walineSmokeParse=${name})`)
      const context = vm.createContext({ window, document, Storage: window.Storage, localStorage: window.localStorage, console, setTimeout, clearTimeout })
      vm.runInContext(instrumented, context)
      check(context.__walineSmokeParse)
    } else {
      const temporary = path.join(path.dirname(file), `.waline-smoke-${process.pid}-${path.basename(file)}`)
      try {
        fs.writeFileSync(temporary, source + `\nexport { ${name} as __smokeParse };\n`)
        const mod = await import(pathToFileURL(temporary).href)
        check(mod.__smokeParse)
      } finally { fs.rmSync(temporary, { force: true }) }
    }
  }
  // Neither an unknown source nor an upstream update may silently skip sanitization.
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'waline-patch-'))
  try {
    fs.writeFileSync(path.join(temporary, 'package.json'), JSON.stringify({ version: '999.0.0' }))
    assert.throws(() => patch(temporary), /changed upstream version/)
    fs.writeFileSync(path.join(temporary, 'package.json'), JSON.stringify({ version: manifest.version }))
    fs.mkdirSync(path.join(temporary, 'dist'))
    fs.writeFileSync(path.join(temporary, manifest.files[0].path), 'unexpected source')
    assert.throws(() => patch(temporary), /Unexpected Waline source/)
    assert.throws(() => transform('unknown', 'dist/slim.js', ''), /Unexpected Waline Markdown sink/)
  } finally { fs.rmSync(temporary, { recursive: true, force: true }); dom.window.close() }
  console.log(`Waline security smoke passed: ${assertions} attack/format cases across four published entries; patch idempotence and fail-closed checks passed`)
}
main().catch(error => { console.error(error); process.exitCode = 1 })
