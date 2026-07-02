import { useState, useEffect } from 'react'
import { electronBootstrap } from '@slayzone/transport/client'
import { Button, Input, Label, toast } from '@slayzone/ui'
import { SettingsTabIntro } from './SettingsTabIntro'

type Mode = 'local' | 'remote'
type ProbeState =
  | { kind: 'idle' }
  | { kind: 'probing' }
  | { kind: 'ok'; normalizedUrl: string }
  | { kind: 'fail'; reason: string }

/**
 * Server-mode toggle (slice 7). Deliberately NOT backed by the settings DB:
 * in remote mode the DB lives on the remote server, so the mode must come from
 * the local pre-boot config file — read via `getServerUrl` and written via
 * `setBootSettings` (both bootstrap IPCs). The /health probe runs in the main
 * process (`probeServerHealth`) because the renderer CSP only allows ws(s)
 * connects and /health sets no CORS headers.
 */
export function ServerSettingsTab() {
  const [mode, setMode] = useState<Mode>('local')
  const [url, setUrl] = useState('')
  const [savedMode, setSavedMode] = useState<Mode>('local')
  const [savedUrl, setSavedUrl] = useState('')
  const [probe, setProbe] = useState<ProbeState>({ kind: 'idle' })
  const [saving, setSaving] = useState(false)

  // SSH provisioning: start @slayzone/server on a remote host over SSH+tmux and
  // open a loopback tunnel to it. On success the returned local ws URL is dropped
  // into the Server URL field, ready to Save & relaunch through the normal path.
  const [sshTarget, setSshTarget] = useState('')
  const [sshRepoDir, setSshRepoDir] = useState('')
  const [sshPort, setSshPort] = useState('4400')
  const [provisioning, setProvisioning] = useState(false)

  useEffect(() => {
    void electronBootstrap.getServerUrl().then((server) => {
      setMode(server.mode)
      setSavedMode(server.mode)
      // Local mode reports the embedded port URL — only a configured remote
      // URL belongs in the input.
      if (server.mode === 'remote') {
        setUrl(server.url)
        setSavedUrl(server.url)
      }
    })
  }, [])

  const dirty = mode !== savedMode || (mode === 'remote' && url.trim() !== savedUrl.trim())

  const validateUrl = async (): Promise<void> => {
    setProbe({ kind: 'probing' })
    const result = await electronBootstrap.probeServerHealth(url)
    if (result.ok && result.normalizedUrl) {
      setProbe({ kind: 'ok', normalizedUrl: result.normalizedUrl })
    } else {
      setProbe({ kind: 'fail', reason: result.error ?? 'Unreachable' })
    }
  }

  const save = async (): Promise<void> => {
    setSaving(true)
    try {
      await electronBootstrap.setBootSettings(
        mode === 'remote' ? { server_mode: mode, remote_server_url: url } : { server_mode: mode }
      )
      // Mode change always requires a relaunch — embedded-server start/skip
      // is decided at boot time in main. The button label is the consent.
      await electronBootstrap.relaunch()
      // Under Playwright relaunch is a no-op — reflect the saved state.
      setSavedMode(mode)
      setSavedUrl(url.trim())
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      toast.error(`Failed to save: ${msg}`)
    } finally {
      setSaving(false)
    }
  }

  const provisionViaSsh = async (): Promise<void> => {
    const target = sshTarget.trim()
    const remoteRepoDir = sshRepoDir.trim()
    const remotePort = Number(sshPort.trim())
    if (!target || !remoteRepoDir || !Number.isInteger(remotePort) || remotePort <= 0) {
      toast.error('SSH target, repo dir and a valid port are required')
      return
    }
    setProvisioning(true)
    setProbe({ kind: 'idle' })
    try {
      const { localUrl } = await electronBootstrap.connectRemoteProject({
        // App-wide remote (not per-project): a stable session id keyed on the
        // target host so a dropped connection reattaches instead of duplicating.
        projectId: target.replace(/[^A-Za-z0-9_-]/g, '-'),
        target,
        remoteRepoDir,
        remotePort,
        startCmd: 'node packages/apps/server/dist/bin.cjs'
      })
      setUrl(localUrl)
      setProbe({ kind: 'ok', normalizedUrl: localUrl })
      toast.success('Remote provisioned — Save & relaunch to connect')
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setProbe({ kind: 'fail', reason: msg })
      toast.error(`SSH provision failed: ${msg}`)
    } finally {
      setProvisioning(false)
    }
  }

  return (
    <div className="space-y-6">
      <SettingsTabIntro
        title="Server"
        description="Run SlayZone with the backend embedded in this app (Local) or pointed at a remote @slayzone/server instance you host yourself (Remote)."
      />

      <div className="space-y-3">
        <Label className="text-base font-semibold">Mode</Label>
        <div className="flex flex-col gap-2">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="radio"
              name="server_mode"
              value="local"
              checked={mode === 'local'}
              onChange={() => setMode('local')}
              className="mt-1"
              data-testid="server-mode-local"
            />
            <div>
              <div className="text-sm font-medium">Local</div>
              <div className="text-muted-foreground text-xs">
                Backend runs in this app. Default.
              </div>
            </div>
          </label>
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="radio"
              name="server_mode"
              value="remote"
              checked={mode === 'remote'}
              onChange={() => setMode('remote')}
              className="mt-1"
              data-testid="server-mode-remote"
            />
            <div>
              <div className="text-sm font-medium">Remote</div>
              <div className="text-muted-foreground text-xs">
                Connect to a self-hosted <code>@slayzone/server</code>. Tasks, agents and
                integrations run on that machine; this app becomes a client.
              </div>
            </div>
          </label>
        </div>
      </div>

      {mode === 'remote' && (
        <div className="space-y-3">
          <Label className="text-base font-semibold">Provision via SSH</Label>
          <div className="text-muted-foreground text-xs">
            Start <code>@slayzone/server</code> on a remote host over SSH (in tmux) and open a
            loopback tunnel to it. Fills the Server URL below on success.
          </div>
          <div className="flex flex-col gap-2">
            <Input
              value={sshTarget}
              onChange={(e) => setSshTarget(e.target.value)}
              placeholder="SSH target — user@host"
              className="max-w-lg font-mono"
              data-testid="ssh-target"
            />
            <Input
              value={sshRepoDir}
              onChange={(e) => setSshRepoDir(e.target.value)}
              placeholder="Remote repo dir — /home/me/slayzone"
              className="max-w-lg font-mono"
              data-testid="ssh-repo-dir"
            />
            <Input
              value={sshPort}
              onChange={(e) => setSshPort(e.target.value)}
              placeholder="Remote server port — 4400"
              className="max-w-[12rem] font-mono"
              data-testid="ssh-port"
            />
            <Button
              variant="outline"
              className="max-w-fit"
              disabled={provisioning || !sshTarget.trim() || !sshRepoDir.trim()}
              onClick={() => {
                void provisionViaSsh()
              }}
              data-testid="ssh-provision-button"
            >
              {provisioning ? 'Provisioning…' : 'Provision via SSH'}
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <Label className="text-base font-semibold">Server URL</Label>
        <div className="flex items-center gap-2">
          <Input
            value={url}
            onChange={(e) => {
              setUrl(e.target.value)
              setProbe({ kind: 'idle' })
            }}
            placeholder="http://box.lan:7800 or ws://box.lan:7800/trpc"
            disabled={mode !== 'remote'}
            className="max-w-lg font-mono"
            data-testid="server-remote-url"
          />
          <Button
            variant="outline"
            disabled={mode !== 'remote' || probe.kind === 'probing' || !url.trim()}
            onClick={() => {
              void validateUrl()
            }}
            data-testid="server-probe-button"
          >
            {probe.kind === 'probing' ? 'Checking…' : 'Validate'}
          </Button>
        </div>
        <div className="h-4 text-xs" data-testid="server-probe-result">
          {probe.kind === 'ok' && (
            <span className="text-green-500">✓ reachable — {probe.normalizedUrl}</span>
          )}
          {probe.kind === 'fail' && <span className="text-destructive">✗ {probe.reason}</span>}
        </div>
      </div>

      <div className="flex items-center gap-2 pt-2">
        <Button
          onClick={() => {
            void save()
          }}
          disabled={!dirty || saving || (mode === 'remote' && !url.trim())}
          data-testid="server-save-relaunch"
        >
          {saving ? 'Saving…' : 'Save & relaunch'}
        </Button>
        {dirty && <span className="text-muted-foreground text-xs">Unsaved changes</span>}
      </div>
    </div>
  )
}
