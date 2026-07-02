import { test, expect } from '../../../../../shared/test-utils/ipc-harness.js'
import { connectRemoteProject } from './connect-remote-project.js'

test('connectRemoteProject: fresh session opens tunnel, starts sidecar, returns local url', async () => {
  const execed: string[][] = []
  const deps = {
    probeFreeLocalPort: async () => 41999,
    runSshExec: async (args: string[]) => {
      execed.push(args)
      return { ok: args.join(' ').includes('new-session') }
    },
    hasRemoteSession: async () => false,
    openTunnel: async () => {}, // no real ssh
    probeLocalHealth: async () => true
  }
  const res = await connectRemoteProject({
    projectId: 'p1',
    target: 'me@h',
    remoteRepoDir: '/app',
    remotePort: 4400,
    startCmd: 'node packages/apps/server/dist/bin.cjs',
    deps
  } as never)
  expect(res.localUrl).toBe('ws://127.0.0.1:41999/trpc')
  expect(execed.some((a) => a.join(' ').includes('tmux new-session'))).toBe(true)
})

test('connectRemoteProject: existing session skips start', async () => {
  const execed: string[][] = []
  const deps = {
    probeFreeLocalPort: async () => 42000,
    runSshExec: async (args: string[]) => {
      execed.push(args)
      return { ok: true }
    },
    hasRemoteSession: async () => true,
    openTunnel: async () => {},
    probeLocalHealth: async () => true
  }
  await connectRemoteProject({
    projectId: 'p1',
    target: 'me@h',
    remoteRepoDir: '/app',
    remotePort: 4400,
    startCmd: 'x',
    deps
  } as never)
  expect(execed.some((a) => a.join(' ').includes('tmux new-session'))).toBe(false)
})
