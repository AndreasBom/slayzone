import http from 'node:http'
import { test, expect, resetApp } from '../fixtures/electron'

/**
 * NOTE — GATED live-SSH integration spec (Plan B, Task 6).
 *
 * This test drives the REAL `connectRemoteProject` orchestrator against a REAL
 * SSH target: it opens an actual ssh tunnel and (if needed) starts an actual
 * tmux session running `@slayzone/server` on the remote host. There is no
 * SSH-reachable host in the default dev/CI environment for this repo, so the
 * suite skips itself unless `SLAYZONE_TEST_SSH_TARGET` is set.
 *
 * Run this in an SSH-capable CI job or manually against a real box (see
 * docs/superpowers/plans/2026-07-02-remote-access-plan-b-tunnel-provisioner.md
 * and .superpowers/sdd/task-6-report.md for the exact steps). It is never
 * executed as part of the normal `pnpm test:e2e` run here.
 *
 * Env vars:
 *  - SLAYZONE_TEST_SSH_TARGET       (required to un-skip) e.g. "me@my-remote-box"
 *  - SLAYZONE_TEST_SSH_REPO_DIR     remote checkout dir, default "/app"
 *  - SLAYZONE_TEST_SSH_REMOTE_PORT  remote sidecar port, default "4400"
 *  - SLAYZONE_TEST_SSH_START_CMD    remote start command,
 *                                   default "node packages/apps/server/dist/bin.cjs"
 *
 * The target host needs: a reachable sshd (key-based auth set up so no
 * interactive prompt is needed), tmux, node, and a git checkout of this repo
 * (or at least a built `@slayzone/server`) at SLAYZONE_TEST_SSH_REPO_DIR.
 */

const SSH_TARGET = process.env.SLAYZONE_TEST_SSH_TARGET
const REMOTE_REPO_DIR = process.env.SLAYZONE_TEST_SSH_REPO_DIR ?? '/app'
const REMOTE_PORT = Number(process.env.SLAYZONE_TEST_SSH_REMOTE_PORT ?? '4400')
const START_CMD =
  process.env.SLAYZONE_TEST_SSH_START_CMD ?? 'node packages/apps/server/dist/bin.cjs'

/** GET http://127.0.0.1:<port>/health from the TEST process (not via the app's own probe). */
function fetchHealth(port: number, timeoutMs = 3_000): Promise<{ ok: boolean; status?: number }> {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/health', timeout: timeoutMs }, (res) => {
      const ok = !!res.statusCode && res.statusCode >= 200 && res.statusCode < 300
      res.resume()
      resolve({ ok, status: res.statusCode })
    })
    req.on('error', () => resolve({ ok: false }))
    req.on('timeout', () => {
      req.destroy()
      resolve({ ok: false })
    })
  })
}

test.describe('Live SSH remote connect (gated)', () => {
  // Declarative skip: with no target set (the default here), the whole
  // describe block — including beforeAll — is skipped, so this never
  // launches ssh/tmux/electron for nothing.
  test.skip(!SSH_TARGET, 'requires a reachable SSH target — set SLAYZONE_TEST_SSH_TARGET')

  test.beforeAll(async ({ mainWindow }) => {
    await resetApp(mainWindow)
  })

  test('provisions the remote sidecar and yields a healthy local tunnel', async ({
    mainWindow
  }) => {
    test.setTimeout(60_000)

    const result = (await mainWindow.evaluate(
      (opts) => window.api.app.connectRemoteProject(opts),
      {
        projectId: 'e2e-live-ssh-project',
        target: SSH_TARGET as string,
        remoteRepoDir: REMOTE_REPO_DIR,
        remotePort: REMOTE_PORT,
        startCmd: START_CMD
      }
    )) as { localUrl: string }

    expect(result.localUrl).toMatch(/^ws:\/\/127\.0\.0\.1:\d+\/trpc$/)

    const port = Number(new URL(result.localUrl.replace(/^ws:/, 'http:')).port)
    expect(Number.isFinite(port)).toBe(true)

    // The orchestrator already health-probes internally before resolving, but
    // this is an INDEPENDENT check (from the test process, not the app) that
    // the tunnel is genuinely live — not just that open() resolved.
    const health = await fetchHealth(port)
    expect(health.ok).toBe(true)
  })

  test('the renderer can boot against the provisioned tunnel URL', async ({ mainWindow }) => {
    test.setTimeout(60_000)

    const result = (await mainWindow.evaluate(
      (opts) => window.api.app.connectRemoteProject(opts),
      {
        projectId: 'e2e-live-ssh-project-boot',
        target: SSH_TARGET as string,
        remoteRepoDir: REMOTE_REPO_DIR,
        remotePort: REMOTE_PORT,
        startCmd: START_CMD
      }
    )) as { localUrl: string }

    // Persist the tunnel URL as the boot config. `relaunch` is a Playwright
    // no-op (the harness owns the process lifecycle, same as
    // 100-server-settings-toggle.spec.ts), so this asserts the write path
    // succeeds against a URL that is actually live right now.
    const saved = await mainWindow.evaluate(
      (url) =>
        window.api.app.setBootSettings({ server_mode: 'remote', remote_server_url: url }),
      result.localUrl
    )
    expect(saved.ok).toBe(true)

    const probe = await mainWindow.evaluate(
      (url) => window.api.app.probeServerHealth(url),
      result.localUrl
    )
    expect(probe.ok).toBe(true)
  })
})
