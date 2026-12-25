'use strict'
module.exports = async ({ github, context }) => {
  const fs = require('node:fs')
  const base = context.payload?.pull_request?.base
  if (!/^[a-f0-9]{40}$/.test(base?.sha || '') || base?.ref !== 'main' || base?.repo?.full_name !== `${context.repo.owner}/${context.repo.repo}`) {
    throw Error('No verified main PR base; cannot build a comparison baseline.')
  }
  const { data } = await github.rest.actions.listWorkflowRuns({ ...context.repo, workflow_id: 'deploy-pages.yml', branch: 'main', head_sha: base.sha, status: 'success', per_page: 20 })
  for (const run of data.workflow_runs) {
    if (run.head_sha !== base.sha || run.head_branch !== 'main' || run.conclusion !== 'success') continue
    const { data: artifacts } = await github.rest.actions.listWorkflowRunArtifacts({ ...context.repo, run_id: run.id, per_page: 100 })
    const artifact = artifacts.artifacts.find(item => item.name === 'github-pages' && item.expired === false)
    if (!artifact) continue
    let response
    try {
      response = await github.rest.actions.downloadArtifact({ ...context.repo, artifact_id: artifact.id, archive_format: 'zip' })
    } catch (error) {
      // An artifact may expire between listing and download.
      if (error.status === 404 || error.status === 410) continue
      throw error
    }
    fs.mkdirSync('.tmp', { recursive: true })
    fs.writeFileSync('.tmp/pruning-baseline.zip', Buffer.from(response.data))
    fs.writeFileSync('.tmp/pruning-baseline-meta.json', JSON.stringify({ source: 'pages-artifact', runId: run.id, commit: run.head_sha }))
    console.log(`Pages workflow baseline: run ${run.id}, commit ${run.head_sha}`)
    return { needsBuild: false }
  }
  // Artifact expiry must not disable browser comparison. Build the exact trusted
  // PR base instead; never substitute the candidate output as its own baseline.
  fs.mkdirSync('.tmp', { recursive: true })
  fs.writeFileSync('.tmp/pruning-baseline-meta.json', JSON.stringify({ source: 'rebuilt-pr-base', commit: base.sha }))
  console.log(`No unexpired Pages artifact for this commit; require a separate baseline build at PR base ${base.sha}`)
  return { needsBuild: true }
}
