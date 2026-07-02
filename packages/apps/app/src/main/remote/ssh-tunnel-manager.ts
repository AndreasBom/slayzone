import { spawn, type ChildProcess } from 'node:child_process'
import net from 'node:net'
import { resolveSshBinary, buildTunnelArgs } from './ssh-command.js'
import { normalizeRemoteUrl } from '../boot-config.js'

/** Probes a free OS-assigned local port by binding then immediately closing. */
export function probeFreeLocalPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      srv.close(() => resolve(port))
    })
  })
}

/** Canonical local ws(s) URL a tunnel's local end is reachable at (`ws://127.0.0.1:<port>/trpc`). */
export function localWsUrlFor(localPort: number): string {
  const url = normalizeRemoteUrl(`ws://127.0.0.1:${localPort}`)
  if (!url) throw new Error(`could not normalize local ws url for port ${localPort}`)
  return url
}

/**
 * Manages a single `ssh -N -L` tunnel process forwarding a local port to a
 * remote port on `target`. `spawnFn` is injectable so tests don't launch a
 * real ssh binary.
 */
export class SshTunnel {
  private child: ChildProcess | null = null
  private readonly spawnFn: typeof spawn
  constructor(
    private readonly opts: { target: string; remotePort: number; localPort: number; spawnFn?: typeof spawn }
  ) {
    this.spawnFn = opts.spawnFn ?? spawn
  }

  get localUrl(): string {
    return localWsUrlFor(this.opts.localPort)
  }

  async open(): Promise<void> {
    const args = buildTunnelArgs({
      target: this.opts.target,
      localPort: this.opts.localPort,
      remotePort: this.opts.remotePort,
      extraArgs: ['-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes']
    })
    this.child = this.spawnFn(resolveSshBinary(), args, { stdio: 'ignore' })
    // Readiness: the -N tunnel emits no stdout. Callers health-probe the local
    // port after open(); a spawn 'error' within the first tick rejects.
    await new Promise<void>((resolve, reject) => {
      let settled = false
      this.child?.once('error', (e) => {
        if (!settled) {
          settled = true
          reject(e)
        }
      })
      setImmediate(() => {
        if (!settled) {
          settled = true
          resolve()
        }
      })
    })
  }

  close(): void {
    this.child?.kill()
    this.child = null
  }
}
