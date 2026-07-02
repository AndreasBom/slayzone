// NOTE: authored but not executed locally — native build (electron/node-pty) unavailable
// in the authoring env; must be run in CI / on a working build.
import {
  test,
  expect,
  seed,
  goHome,
  clickProject,
  resetApp,
  createIsolatedGitRepo,
  openTaskById,
  pressMod
} from '../fixtures/electron'
import { execSync } from 'child_process'
import { existsSync, writeFileSync } from 'fs'
import path from 'path'

// Models this spec on:
//  - e2e/git/23-git-worktree.spec.ts — isolated repo per describe, "Branch to worktree"
//    button flow, polling task.worktree_path via the vanilla tRPC client, deterministic
//    task activation via openTaskById (avoids the card-click/search flakiness documented
//    there).
//  - e2e/core/15-task-detail-actions.spec.ts — danger-zone "Archive" button lives inside
//    the task settings panel and opens an AlertDialog; confirming it invokes
//    TaskDetailPage's handleArchive.
//
// Flow under test (TaskDetailPage.tsx handleArchive/handleWtConfirm +
// ArchiveConfirmDialog.tsx, packages/domains/task/src/client/):
//   1. Danger-zone "Archive" button opens the plain AlertDialog ("Archive Task").
//   2. Confirming that AlertDialog calls handleArchive(), which queries
//      task.worktreePreview. If the worktree is dirty, it does NOT archive — instead it
//      opens ArchiveConfirmDialog (title: `Archive "<title>" — worktree has uncommitted
//      changes`, contains "uncommitted changes").
//   3. Clicking "Discard" there calls task.applyWorktreeAction({kind:'discard'}) then
//      archives the task.
test.describe('Archive diff prompt on dirty worktree', () => {
  let projectAbbrev: string
  let repoDir: string
  const branchName = 'worktree-prompt-task' // slugify('Worktree prompt task')

  const getTask = async (page: import('@playwright/test').Page, id: string) =>
    page.evaluate((taskId) => window.getTrpcVanillaClient().task.get.query({ id: taskId }), id)

  const execGit = (command: string) =>
    execSync(command, { cwd: repoDir, stdio: 'pipe' }).toString()

  test.beforeAll(async ({ mainWindow }) => {
    test.setTimeout(90_000)
    await resetApp(mainWindow)
    repoDir = createIsolatedGitRepo('archive-worktree-prompt')

    // Clean up any leftover worktrees/branches from a previous run.
    try {
      const mainWorktree = execGit('git rev-parse --show-toplevel').trim()
      const worktreeList = execGit('git worktree list --porcelain')
      const worktreePaths = worktreeList
        .split('\n')
        .filter((line) => line.startsWith('worktree '))
        .map((line) => line.replace('worktree ', '').trim())
      for (const wt of worktreePaths) {
        if (wt !== mainWorktree) {
          try {
            execGit(`git worktree remove --force "${wt}"`)
          } catch {
            /* ignore */
          }
        }
      }
      execGit('git worktree prune')
    } catch {
      /* ignore */
    }
    try {
      execGit(`git branch -D ${branchName}`)
    } catch {
      /* ignore */
    }

    const s = seed(mainWindow)
    const p = await s.createProject({
      name: 'Archive WT Prompt',
      color: '#f97316',
      path: repoDir
    })
    await s.setSetting('worktree_base_path', '')
    await s.setSetting('worktree_copy_behavior', 'none')
    projectAbbrev = p.name.slice(0, 2).toUpperCase()

    await goHome(mainWindow)
    await clickProject(mainWindow, projectAbbrev)
  })

  // Fresh task per CLAUDE.md E2E rules: hook-mounted state (git panel, dialogs) only
  // initializes on a NEW task tab mount, not by reusing an already-open one.
  test('shows uncommitted-changes prompt on Archive and discards to complete archive', async ({
    mainWindow
  }) => {
    const s = seed(mainWindow)
    const projects = await s.getProjects()
    const project = projects.find((proj: { name: string }) => proj.name === 'Archive WT Prompt')
    expect(project).toBeTruthy()

    const created = await s.createTask({
      projectId: project!.id,
      title: 'Worktree prompt task',
      status: 'todo'
    })
    await s.refreshData()

    await goHome(mainWindow)
    await clickProject(mainWindow, projectAbbrev)
    await openTaskById(mainWindow, created.id)

    // Create the worktree via the git panel's "Branch to worktree" button (same flow as
    // e2e/git/23-git-worktree.spec.ts).
    await pressMod(mainWindow, 'g')
    await expect(mainWindow.getByTestId('task-git-panel').last()).toBeVisible()
    const branchBtn = mainWindow.getByRole('button', { name: /Branch to worktree/ })
    await expect(branchBtn).toBeVisible({ timeout: 10_000 })
    await branchBtn.click()

    let worktreePath = ''
    await expect
      .poll(
        async () => {
          const task = await getTask(mainWindow, created.id)
          worktreePath = task?.worktree_path ?? ''
          return worktreePath
        },
        { timeout: 30_000 }
      )
      .toContain(branchName)

    expect(existsSync(worktreePath)).toBe(true)

    // Write an untracked file directly into the worktree — this is the "uncommitted
    // change" the archive-diff prompt must detect.
    writeFileSync(path.join(worktreePath, 'dirty-file.txt'), 'uncommitted content\n')

    // Re-open the task tab deterministically (fresh mount) before exercising Archive,
    // matching the CLAUDE.md rule to exercise a fresh hook mount rather than relying on
    // an already-open tab's stale effect state.
    await openTaskById(mainWindow, created.id)

    // Danger-zone "Archive" button (settings panel) — see 15-task-detail-actions.spec.ts.
    const archiveBtn = mainWindow.getByRole('button', { name: /^Archive$/ }).first()
    await expect(archiveBtn).toBeVisible()
    await archiveBtn.scrollIntoViewIfNeeded()
    await archiveBtn.click()

    // Plain "Archive Task" confirmation AlertDialog appears first. Radix's
    // AlertDialog.Content renders role="alertdialog" (WAI-ARIA alertdialog pattern),
    // not role="dialog" — getByRole('dialog') never matches it.
    const archiveAlertDialog = mainWindow.getByRole('alertdialog').filter({ hasText: 'Archive Task' }).last()
    await expect(archiveAlertDialog).toBeVisible({ timeout: 3_000 })
    await archiveAlertDialog.getByRole('button', { name: /^Archive$/ }).click()

    // Because the worktree is dirty, ArchiveConfirmDialog should appear instead of the
    // task archiving immediately. Title contains "uncommitted changes"
    // (ArchiveConfirmDialog.tsx: `Archive "<title>" — worktree has uncommitted changes`).
    const wtPromptDialog = mainWindow.getByRole('dialog').filter({ hasText: 'uncommitted changes' }).last()
    await expect(wtPromptDialog).toBeVisible({ timeout: 5_000 })
    await expect(wtPromptDialog.getByText('dirty-file.txt')).toBeVisible()

    // Task must NOT be archived yet — the prompt blocked the immediate archive.
    const beforeDiscard = await getTask(mainWindow, created.id)
    expect(beforeDiscard?.archived_at ?? null).toBeNull()

    await wtPromptDialog.getByRole('button', { name: /^Discard$/ }).click()
    await expect(wtPromptDialog).not.toBeVisible({ timeout: 5_000 })

    // Task archives after Discard is applied, and worktree_path is cleared — archiving
    // cleans up the worktree (mirrors the assertion in
    // e2e/git/23-git-worktree.spec.ts: "archiving a task removes its worktree from git
    // and disk").
    await expect
      .poll(
        async () => {
          const archived = await getTask(mainWindow, created.id)
          return {
            archivedAt: archived?.archived_at ?? null,
            worktreePath: archived?.worktree_path ?? null
          }
        },
        { timeout: 10_000 }
      )
      .toMatchObject({
        archivedAt: expect.any(String),
        worktreePath: null
      })

    // Worktree is gone from disk and from git's bookkeeping — "clean" per the task brief.
    await expect.poll(() => existsSync(worktreePath)).toBe(false)
    await expect.poll(() => execGit('git worktree list --porcelain')).not.toContain(worktreePath)
  })
})
