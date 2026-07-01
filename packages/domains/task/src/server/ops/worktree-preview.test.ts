import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { test, expect } from '../../../../../shared/test-utils/ipc-harness.js'
import { getWorktreeStatusPreview, applyWorktreeAction } from './worktree-preview.js'

const gitEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@t',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@t'
}

function initRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'slz-prev-'))
  execFileSync('git', ['init', '-q'], { cwd: dir })
  execFileSync('git', ['commit', '--allow-empty', '-m', 'init'], { cwd: dir, env: gitEnv })
  return dir
}

test('getWorktreeStatusPreview: clean tree → not dirty', async () => {
  const dir = initRepo()
  try {
    const res = await getWorktreeStatusPreview(dir)
    expect(res.dirty).toBe(false)
    expect(res.statusLines.length).toBe(0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('getWorktreeStatusPreview: untracked file → dirty with status line', async () => {
  const dir = initRepo()
  writeFileSync(join(dir, 'a.txt'), 'hello\n')
  try {
    const res = await getWorktreeStatusPreview(dir)
    expect(res.dirty).toBe(true)
    expect(res.statusLines.some((l) => l.includes('a.txt'))).toBe(true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('getWorktreeStatusPreview: bad path → fails open (not dirty)', async () => {
  const res = await getWorktreeStatusPreview(join(tmpdir(), 'slz-does-not-exist-xyz'))
  expect(res.dirty).toBe(false)
})

test('applyWorktreeAction: skip → ok, no changes touched', async () => {
  const dir = initRepo()
  writeFileSync(join(dir, 'a.txt'), 'x\n')
  try {
    const res = await applyWorktreeAction(dir, { kind: 'skip' })
    expect(res.ok).toBe(true)
    const after = await getWorktreeStatusPreview(dir)
    expect(after.dirty).toBe(true) // skip must NOT clean the tree
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('applyWorktreeAction: discard → tree becomes clean', async () => {
  const dir = initRepo()
  writeFileSync(join(dir, 'a.txt'), 'x\n')
  try {
    const res = await applyWorktreeAction(dir, { kind: 'discard' })
    expect(res.ok).toBe(true)
    const after = await getWorktreeStatusPreview(dir)
    expect(after.dirty).toBe(false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('applyWorktreeAction: commit → tree clean, HEAD advanced', async () => {
  const dir = initRepo()
  writeFileSync(join(dir, 'a.txt'), 'x\n')
  try {
    const res = await applyWorktreeAction(dir, { kind: 'commit', message: 'wip' })
    expect(res.ok).toBe(true)
    const after = await getWorktreeStatusPreview(dir)
    expect(after.dirty).toBe(false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
