import { test, expect } from '../../../../../shared/test-utils/ipc-harness.js'
import { buildTunnelArgs, buildRemoteExecArgs, hostOf } from './ssh-command.js'

test('buildTunnelArgs: -N -L localhost forward, target last', () => {
  const args = buildTunnelArgs({ target: 'me@example.com', localPort: 41999, remotePort: 4400 })
  expect(args).toEqual(['-N', '-L', '41999:127.0.0.1:4400', 'me@example.com'])
})

test('buildTunnelArgs: extraArgs inserted before target', () => {
  const args = buildTunnelArgs({ target: 'h', localPort: 1, remotePort: 2, extraArgs: ['-o', 'BatchMode=yes'] })
  expect(args).toEqual(['-N', '-L', '1:127.0.0.1:2', '-o', 'BatchMode=yes', 'h'])
})

test('buildRemoteExecArgs: target then command', () => {
  expect(buildRemoteExecArgs('me@h', 'tmux has-session -t s')).toEqual(['me@h', 'tmux has-session -t s'])
})

test('hostOf: strips user@, returns host only', () => {
  expect(hostOf('me@example.com')).toBe('example.com')
  expect(hostOf('example.com')).toBe('example.com')
})
