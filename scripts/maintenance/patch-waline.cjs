'use strict'
// Local mitigation only. Keep GHSA-crj3-q72p-ggqm visible until an upstream fix is verified.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const manifest = require('../../patches/waline-security.json')
const digest = source => crypto.createHash('sha256').update(source).digest('hex')
const guard = `function __walineSanitizeHtml(html) {
  if (typeof __walineDOMPurify.sanitize !== 'function') throw new Error('Waline preview requires a browser sanitizer');
  return __walineDOMPurify.sanitize(html, { FORBID_TAGS: ['form', 'input', 'style'], FORBID_ATTR: ['autoplay', 'style'] });
}\n`
function transform(source, filename, purifier) {
  const pattern = /return i\.parse\((dt|ht|Xi|Zi)\(e,t\)\)/g
  const matches = [...source.matchAll(pattern)]
  if (matches.length !== 1) throw Error(`Unexpected Waline Markdown sink: ${filename}`)
  const prefix = filename.endsWith('.umd.js')
    ? `const __walineDOMPurify = (() => { const module = {exports: {}}; const exports = module.exports;\n${purifier}\nreturn module.exports; })();\n`
    : `import __walineDOMPurify from 'dompurify';\n`
  return prefix + guard + source.replace(pattern, (_, emoji) => `return __walineSanitizeHtml(i.parse(${emoji}(e,t)))`)
}
function patch(directory = path.dirname(require.resolve('@waline/client/package.json'))) {
  const version = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8')).version
  if (version !== manifest.version) throw Error('Review Waline mitigation for changed upstream version')
  const purifier = fs.readFileSync(require.resolve('dompurify'), 'utf8')
  if (digest(purifier) !== manifest.purifierSha256) throw Error('Review Waline mitigation for changed DOMPurify source')
  // Check every original/patched digest before writing anything. Never patch unknown upstream code.
  const pending = manifest.files.map(entry => {
    const file = path.join(directory, entry.path)
    const source = fs.readFileSync(file, 'utf8')
    if (digest(source) === entry.patched) return null
    if (digest(source) !== entry.original) throw Error(`Unexpected Waline source: ${entry.path}`)
    const fixed = transform(source, entry.path, purifier)
    if (digest(fixed) !== entry.patched) throw Error(`Unexpected Waline mitigation result: ${entry.path}`)
    return { file, fixed }
  }).filter(Boolean)
  for (const { file, fixed } of pending) fs.writeFileSync(file, fixed)
  console.log('Verified Waline preview sanitization across slim, component, full ESM and UMD entries')
}
module.exports = { patch, transform, digest }
if (require.main === module) {
  try { patch() } catch (error) { console.error(error.message); process.exitCode = 1 }
}
