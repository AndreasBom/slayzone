import { spawn } from 'node:child_process'
import { probeFreeLocalPort as realProbeFreeLocalPort, SshTunnel, localWsUrlFor } from './ssh-tunnel-manager.js'
import { buildProvisionPlan, probeLocalHealth as realProbeLocalHealth } from './remote-provisioner.js'
import { resolveSshBinary } from './ssh-command.js'

const HEALTH_RETRY_ATTEMPTS = 20
const HEALTH_RETRY_DELAY_MS = 500

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Runs a remote ssh command to completion; resolves `ok: true` on exit code 0. */
function defaultRunSshExec(args: string[]): Promise<{ ok: boolean }> {
  return new Promise((resolve) => {
    const child = spawn(resolveSshBinary(), args, { stdio: 'ignore' })
    child.once('error', () => resolve({ ok: false }))
    child.once('close', (code) => resolve({ ok: code === 0 }))
  })
}

export type ConnectRemoteProjectDeps = {
  probeFreeLocalPort: () => Promise<number>
  runSshExec: (args: string[]) => Promise<{ ok: boolean }>
  hasRemoteSession: (target: string, session: string) => Promise<boolean>
  openTunnel: (opts: { target: string; remotePort: number; localPort: number }) => Promise<void>
  probeLocalHealth: (port: number, timeoutMs?: number) => Promise<boolean>
}

export type ConnectRemoteProjectOpts = {
  projectId: string
  target: string
  remoteRepoDir: string
  remotePort: number
  startCmd: string
  deps?: Partial<ConnectRemoteProjectDeps>
}

/**
 * Orchestrates connecting to a remote project's sidecar end-to-end:
 *
 * 1. Probe a free local port (the tunnel's local end).
 * 2. Ensure the remote tmux session is running — start the sidecar only if
 *    `hasRemoteSession` says it isn't already (idempotent reconnects don't
 *    re-launch a running process).
 * 3. Open the ssh tunnel forwarding the local port to the remote sidecar port.
 * 4. Health-probe the local port until it answers or the retry budget is
 *    exhausted. `SshTunnel.open()` resolving does NOT prove liveness (e.g. an
 *    auth failure with `ExitOnForwardFailure` kills the process just after
 *    open() returns) — `probeLocalHealth` is the only real source of truth
 *    (see Task 3/4 notes in ssh-tunnel-manager.ts / remote-provisioner.ts).
 *
 * `deps` is an injectable seam so tests can fake spawn/exec/health-probe and
 * never touch a real ssh binary or network socket; it defaults to the real
 * modules. The pure start-vs-skip decision is driven entirely by
 * `hasRemoteSession`.
 */
export async function connectRemoteProject(opts: ConnectRemoteProjectOpts): Promise<{ localUrl: string }> {
  const plan = buildProvisionPlan({
    projectId: opts.projectId,
    target: opts.target,
    remoteRepoDir: opts.remoteRepoDir,
    remotePort: opts.remotePort,
    startCmd: opts.startCmd
  })

  const probeFreeLocalPort = opts.deps?.probeFreeLocalPort ?? realProbeFreeLocalPort
  const runSshExec = opts.deps?.runSshExec ?? defaultRunSshExec
  const hasRemoteSession =
    opts.deps?.hasRemoteSession ?? (async () => (await runSshExec(plan.hasSessionArgs)).ok)
  const probeLocalHealth = opts.deps?.probeLocalHealth ?? realProbeLocalHealth

  const localPort = await probeFreeLocalPort()
  const localUrl = localWsUrlFor(localPort)

  const sessionRunning = await hasRemoteSession(opts.target, plan.session)
  if (!sessionRunning) {
    const started = await runSshExec(plan.startArgs)
    if (!started.ok) {
      throw new Error(`Failed to start remote sidecar (tmux session "${plan.session}" on ${opts.target})`)
    }
  }

  // Only the default (non-injected) path constructs a real SshTunnel — keep a
  // reference so a failed health probe can tear it down instead of leaking an
  // ssh child process.
  const ownedTunnelRef: { current: SshTunnel | null } = { current: null }
  const openTunnel =
    opts.deps?.openTunnel ??
    (async (tunnelOpts: { target: string; remotePort: number; localPort: number }) => {
      const tunnel = new SshTunnel(tunnelOpts)
      ownedTunnelRef.current = tunnel
      await tunnel.open()
    })
  await openTunnel({ target: opts.target, remotePort: opts.remotePort, localPort })

  let healthy = false
  for (let attempt = 0; attempt < HEALTH_RETRY_ATTEMPTS; attempt++) {
    healthy = await probeLocalHealth(localPort)
    if (healthy) break
    if (attempt < HEALTH_RETRY_ATTEMPTS - 1) await sleep(HEALTH_RETRY_DELAY_MS)
  }

  if (!healthy) {
    ownedTunnelRef.current?.close()
    throw new Error(
      `Remote sidecar on ${opts.target} did not become healthy on local port ${localPort} ` +
        `after ${HEALTH_RETRY_ATTEMPTS} attempts (${(HEALTH_RETRY_ATTEMPTS * HEALTH_RETRY_DELAY_MS) / 1000}s)`
    )
  }

  return { localUrl }
}
