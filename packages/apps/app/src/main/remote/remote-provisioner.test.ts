import { test, expect } from '../../../../../shared/test-utils/ipc-harness.js'
import { buildProvisionPlan } from './remote-provisioner.js'

test('buildProvisionPlan: has-session + start argv target the right session/command', () => {
  const plan = buildProvisionPlan({
    projectId: 'p1', target: 'me@h', remoteRepoDir: '/app', remotePort: 4400,
    startCmd: 'node packages/apps/server/dist/bin.cjs'
  })
  expect(plan.session).toBe('slayzone-p1')
  // has-session probe
  expect(plan.hasSessionArgs).toContain('me@h')
  expect(plan.hasSessionArgs.join(' ')).toContain('tmux has-session -t slayzone-p1')
  // start command carries env + start
  const startStr = plan.startArgs.join(' ')
  expect(startStr).toContain('me@h')
  expect(startStr).toContain('tmux new-session -d -s slayzone-p1')
  expect(startStr).toContain('SLAYZONE_PORT=4400')
  expect(startStr).toContain('cd /app')
})
