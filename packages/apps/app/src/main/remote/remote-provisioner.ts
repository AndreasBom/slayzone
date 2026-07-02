import http from 'node:http'
import { buildRemoteExecArgs } from './ssh-command.js'
import { tmuxSessionNameFor, buildStartSidecarCommand, buildHasSessionCommand } from './tmux.js'

/**
 * GET http://127.0.0.1:<port>/health — true on 2xx, false on any error/timeout.
 * Never throws; never optimistically resolves true. This is the real source of
 * truth for tunnel liveness (SshTunnel.open() resolves optimistically and
 * can't prove the tunnel survives past open — e.g. auth failure with
 * ExitOnForwardFailure kills it just after open()).
 */
export function probeLocalHealth(port: number, timeoutMs = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/health', timeout: timeoutMs }, (res) => {
      const ok = !!res.statusCode && res.statusCode >= 200 && res.statusCode < 300
      res.resume()
      resolve(ok)
    })
    req.on('error', () => resolve(false))
    req.on('timeout', () => {
      req.destroy()
      resolve(false)
    })
  })
}

/** Pure: builds the ssh argv to (a) check for an existing tmux session and (b) start the sidecar. */
export function buildProvisionPlan(opts: {
  projectId: string
  target: string
  remoteRepoDir: string
  remotePort: number
  startCmd: string
}): { session: string; hasSessionArgs: string[]; startArgs: string[] } {
  const session = tmuxSessionNameFor(opts.projectId)
  const hasSessionArgs = buildRemoteExecArgs(opts.target, buildHasSessionCommand(session))
  const startCommand = buildStartSidecarCommand({
    session,
    remoteRepoDir: opts.remoteRepoDir,
    host: '127.0.0.1',
    port: opts.remotePort,
    startCmd: opts.startCmd
  })
  const startArgs = buildRemoteExecArgs(opts.target, startCommand)
  return { session, hasSessionArgs, startArgs }
}
