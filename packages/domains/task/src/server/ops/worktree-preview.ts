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
