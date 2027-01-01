'use strict'
// Compatibility only: keep the fixed 11.x matching engine and its ESM exports.
// Old build tools require a callable CommonJS export. No 3.x implementation is retained.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const manifest = require('../../patches/minimatch-compatibility.json')
const digest = value => crypto.createHash('sha256').update(value).digest('hex')
const suffix = '\n// Blog build-tool CommonJS compatibility; matching remains upstream minimatch 11.\nmodule.exports = Object.assign(function minimatchCompat(...args) { return exports.minimatch(...args) }, exports);\n'
function patch(directory) {
  const metadata = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'))
  if (metadata.version !== manifest.version) throw Error('Review minimatch compatibility for changed upstream version')
  const file = path.join(directory, manifest.file)
  const source = fs.readFileSync(file, 'utf8')
  const alreadyPatched = digest(source) === manifest.patched
  if (!alreadyPatched && (digest(source) !== manifest.original || digest(source + suffix) !== manifest.patched)) throw Error('Unexpected minimatch source')
  preferCommonJS(directory, metadata, manifest.file)
  if (!alreadyPatched) fs.writeFileSync(file, source + suffix)
}
function preferCommonJS(directory, metadata, file) {
  const entry = metadata.exports?.['.']
  if (entry?.require?.default !== './' + file || entry.import?.default !== './dist/esm/index.min.js') throw Error('Unexpected matching package exports')
  // Node 22+ can select module-sync before require. Prefer CommonJS only for require().
  if (Object.keys(entry)[0] !== 'require') {
    metadata.exports['.'] = { require: entry.require, ...entry }
    fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify(metadata, null, 2) + '\n')
  }
}
function patchGlob(directory) {
  const metadata = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'))
  if (metadata.version !== '15.0.21') throw Error('Review glob compatibility for changed upstream version')
  const file = path.join(directory, 'dist/commonjs/index.min.js')
  const source = fs.readFileSync(file, 'utf8')
  const adapter = `

// Retain the callback interface used by legacy build tools.
const upstreamGlob = module.exports
function globCompat(pattern, options, callback) {
  if (typeof options === 'function') {
    callback = options
    options = undefined
  }
  const result = upstreamGlob.glob(pattern, options)
  if (callback === undefined) return result
  result.then(files => callback(null, files), error => callback(error))
}
module.exports = Object.defineProperties(globCompat, Object.getOwnPropertyDescriptors(upstreamGlob))
`
  const original = source.endsWith(adapter) ? source.slice(0, -adapter.length) : source
  if (digest(original) !== 'd0e1ecc56008c452aabdf59abbf0f9d98b46523741ca4b30dbd7875699628a50') throw Error('Unexpected glob source')
  preferCommonJS(directory, metadata, 'dist/commonjs/index.min.js')
  if (original === source) fs.writeFileSync(file, source + adapter)
}
function patchInstalled() {
  patch(path.dirname(require.resolve('minimatch/package.json')))
  patchGlob(path.dirname(require.resolve('glob/package.json')))
}
module.exports = { patch, patchGlob }
if (require.main === module) {
  try { patchInstalled(); console.log('Verified minimatch 11 CommonJS compatibility') }
  catch (error) { console.error(error.message); process.exitCode = 1 }
}
