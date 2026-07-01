import { execAsync } from '@slayzone/worktrees/server'

export interface WorktreeStatusPreview {
  dirty: boolean
  statusLines: string[]
  diffStat: string
}

/**
 * Snapshot of pending changes in a worktree, used by the archive flow to decide
 * whether to prompt (stash / commit / discard) before removing the worktree.
 * Runs locally on the host/sidecar via execAsync.
 *
 * Fails open (`dirty: false`) on any git failure so the archive flow is never
 * blocked by a transient error.
 */
export async function getWorktreeStatusPreview(
  worktreePath: string
): Promise<WorktreeStatusPreview> {
  try {
    const status = await execAsync('git', ['status', '--porcelain'], { cwd: worktreePath })
    if (status.status !== 0) {
      return { dirty: false, statusLines: [], diffStat: '' }
    }
    const statusLines = status.stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0)

    let diffStat = ''
    if (statusLines.length > 0) {
      const diff = await execAsync('git', ['diff', '--stat', 'HEAD'], { cwd: worktreePath })
      if (diff.status === 0) diffStat = diff.stdout
    }

    return { dirty: statusLines.length > 0, statusLines, diffStat }
  } catch {
    return { dirty: false, statusLines: [], diffStat: '' }
  }
}

export type WorktreeAction =
  | { kind: 'stash' }
  | { kind: 'commit'; message: string }
  | { kind: 'discard' }
  | { kind: 'skip' }

export interface ApplyWorktreeActionResult {
  ok: boolean
  error?: string
}

/**
 * Apply a pre-archive action to a worktree. Runs locally via execAsync.
 * - stash:   git stash push --include-untracked -m slayzone:archive:<n>
 * - commit:  git add -A && git commit -m <message>
 * - discard: git reset --hard HEAD && git clean -fd
 * - skip:    no-op
 * Returns { ok: false, error } on any git failure so the caller can abort.
 */
export async function applyWorktreeAction(
  worktreePath: string,
  action: WorktreeAction
): Promise<ApplyWorktreeActionResult> {
  if (action.kind === 'skip') return { ok: true }
  const exec = (args: string[]) => execAsync('git', args, { cwd: worktreePath })

  try {
    if (action.kind === 'stash') {
      // Date.now() is fine here — this is host runtime code, not a workflow script.
      const r = await exec(['stash', 'push', '--include-untracked', '-m', `slayzone:archive:${Date.now()}`])
      return r.status === 0 ? { ok: true } : { ok: false, error: r.stderr.trim() || 'stash failed' }
    }
    if (action.kind === 'commit') {
      const add = await exec(['add', '-A'])
      if (add.status !== 0) return { ok: false, error: add.stderr.trim() || 'git add failed' }
      const commit = await exec(['commit', '-m', action.message])
      return commit.status === 0 ? { ok: true } : { ok: false, error: commit.stderr.trim() || 'git commit failed' }
    }
    // discard
    const reset = await exec(['reset', '--hard', 'HEAD'])
    if (reset.status !== 0) return { ok: false, error: reset.stderr.trim() || 'git reset failed' }
    const clean = await exec(['clean', '-fd'])
    return clean.status === 0 ? { ok: true } : { ok: false, error: clean.stderr.trim() || 'git clean failed' }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}
