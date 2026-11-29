'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const download = require('./download-pruning-baseline.cjs')
const baseSha = 'a'.repeat(40)
const context = { repo: { owner: 'owner', repo: 'blog' }, payload: { pull_request: { base: { sha: baseSha, ref: 'main', repo: { full_name: 'owner/blog' } } } } }
async function isolated(fn) {
  const original = process.cwd(), directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pruning-baseline-'))
  process.chdir(directory)
  try { await fn() } finally { process.chdir(original); fs.rmSync(directory, { recursive: true, force: true }) }
}
function api(runs = [], artifacts = [], archive = Buffer.from('archive')) {
  return { rest: { actions: {
    listWorkflowRuns: async () => ({ data: { workflow_runs: runs } }),
    listWorkflowRunArtifacts: async () => ({ data: { artifacts } }),
    downloadArtifact: async () => ({ data: archive })
  } } }
}
test('uses an available Pages artifact and records its provenance', async () => isolated(async () => {
  const github = api([{ id: 7, head_sha: 'b'.repeat(40) }], [{ id: 8, name: 'github-pages', expired: false }])
  assert.deepEqual(await download({ github, context }), { needsBuild: false })
  assert.equal(fs.readFileSync('.tmp/pruning-baseline.zip', 'utf8'), 'archive')
  assert.equal(JSON.parse(fs.readFileSync('.tmp/pruning-baseline-meta.json')).source, 'pages-artifact')
}))
test('expired artifacts require a separate build of the exact main base', async () => isolated(async () => {
  const github = api([{ id: 7 }], [{ id: 8, name: 'github-pages', expired: true }])
  assert.deepEqual(await download({ github, context }), { needsBuild: true })
  assert(!fs.existsSync('.tmp/pruning-baseline.zip'))
  assert.deepEqual(JSON.parse(fs.readFileSync('.tmp/pruning-baseline-meta.json')), { source: 'rebuilt-pr-base', commit: baseSha })
}))
test('missing artifacts cannot fall back to the PR head or an untrusted base', async () => isolated(async () => {
  for (const base of [undefined, { sha: 'main', ref: 'main', repo: { full_name: 'owner/blog' } },
    { sha: baseSha, ref: 'other', repo: { full_name: 'owner/blog' } },
    { sha: baseSha, ref: 'main', repo: { full_name: 'other/blog' } }]) {
    await assert.rejects(download({ github: api(), context: { ...context, payload: { pull_request: { base } } } }), /no verified main PR base/)
  }
}))
test('API and download errors still fail closed', async () => isolated(async () => {
  const github = api()
  github.rest.actions.listWorkflowRuns = async () => { throw Error('API unavailable') }
  await assert.rejects(download({ github, context }), /API unavailable/)
  const broken = api([{ id: 7 }], [{ id: 8, name: 'github-pages', expired: false }])
  broken.rest.actions.downloadArtifact = async () => { throw Error('download unavailable') }
  await assert.rejects(download({ github: broken, context }), /download unavailable/)
}))
