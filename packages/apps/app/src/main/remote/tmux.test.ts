import { test, expect } from '../../../../../shared/test-utils/ipc-harness.js'
import {
  tmuxSessionNameFor, buildStartSidecarCommand, buildHasSessionCommand, buildKillSessionCommand
} from './tmux.js'

test('tmuxSessionNameFor: stable, sanitized', () => {
  expect(tmuxSessionNameFor('proj-123')).toBe('slayzone-proj-123')
  expect(tmuxSessionNameFor('a b/c.d')).toBe('slayzone-a-b-c-d')
})

test('buildStartSidecarCommand: tmux detached, env + cd + start', () => {
  const cmd = buildStartSidecarCommand({
    session: 'slayzone-p', remoteRepoDir: '/home/me/app', host: '127.0.0.1', port: 4400,
    startCmd: 'node packages/apps/server/dist/bin.cjs'
  })
  expect(cmd).toContain('tmux new-session -d -s slayzone-p')
  expect(cmd).toContain('cd /home/me/app')
  expect(cmd).toContain('SLAYZONE_HOST=127.0.0.1')
  expect(cmd).toContain('SLAYZONE_PORT=4400')
  expect(cmd).toContain('SLAYZONE_SUPERVISED=1')
  expect(cmd).toContain('node packages/apps/server/dist/bin.cjs')
})

test('buildStartSidecarCommand: escapes single quotes so a value cannot break out', () => {
  const cmd = buildStartSidecarCommand({
    session: 'slayzone-p', remoteRepoDir: "/home/o'brien/app", host: '127.0.0.1', port: 4400,
    startCmd: 'node bin.cjs'
  })
  // Outer wrapping stays a single balanced single-quoted word: the only way that
  // holds with an apostrophe in the path is the POSIX '\'' escape sequence.
  expect(cmd).toContain(`/home/o'\\''brien/app`)
  // No bare (unescaped) apostrophe survives inside the value.
  expect(cmd).not.toContain("o'brien")
})

test('has/kill session commands', () => {
  expect(buildHasSessionCommand('s')).toBe('tmux has-session -t s')
  expect(buildKillSessionCommand('s')).toBe('tmux kill-session -t s')
})
