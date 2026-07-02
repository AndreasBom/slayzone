import { test, expect } from '../../../../../shared/test-utils/ipc-harness.js'
import { EventEmitter } from 'node:events'
import { localWsUrlFor, SshTunnel } from './ssh-tunnel-manager.js'

test('localWsUrlFor: normalized ws url with /trpc', () => {
  expect(localWsUrlFor(41999)).toBe('ws://127.0.0.1:41999/trpc')
})

test('SshTunnel.open: spawns ssh with tunnel args and resolves; localUrl set', async () => {
  const calls: { bin: string; args: string[] }[] = []
  const fakeSpawn = ((bin: string, args: string[]) => {
    calls.push({ bin, args })
    const cp = new EventEmitter() as EventEmitter & { kill: () => void }
    cp.kill = () => {}
    return cp as never
  }) as never
  const t = new SshTunnel({ target: 'me@h', remotePort: 4400, localPort: 41999, spawnFn: fakeSpawn })
  await t.open()
  expect(calls.length).toBe(1)
  expect(calls[0].args).toContain('-L')
  expect(calls[0].args).toContain('41999:127.0.0.1:4400')
  expect(calls[0].args).toContain('me@h')
  expect(t.localUrl).toBe('ws://127.0.0.1:41999/trpc')
  t.close()
})
