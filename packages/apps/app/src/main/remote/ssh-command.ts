import { existsSync } from 'node:fs'

/** Absolute ssh binary on Windows (System32 OpenSSH), else 'ssh'. */
export function resolveSshBinary(): string {
  if (process.platform === 'win32') {
    const sys = process.env.WINDIR ? `${process.env.WINDIR}\\System32\\OpenSSH\\ssh.exe` : ''
    if (sys && existsSync(sys)) return sys
  }
  return 'ssh'
}

export function buildTunnelArgs(opts: {
  target: string
  localPort: number
  remotePort: number
  extraArgs?: string[]
}): string[] {
  return ['-N', '-L', `${opts.localPort}:127.0.0.1:${opts.remotePort}`, ...(opts.extraArgs ?? []), opts.target]
}

export function buildRemoteExecArgs(target: string, remoteCommand: string, extraArgs?: string[]): string[] {
  return [...(extraArgs ?? []), target, remoteCommand]
}

export function hostOf(target: string): string {
  const at = target.lastIndexOf('@')
  return at >= 0 ? target.slice(at + 1) : target
}
