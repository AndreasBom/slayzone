/** Stable tmux session name for a project id, sanitized to [A-Za-z0-9_-]. */
export function tmuxSessionNameFor(projectId: string): string {
  return `slayzone-${projectId.replace(/[^A-Za-z0-9_-]/g, '-')}`
}

/**
 * Escape a string so it survives verbatim inside an outer single-quoted POSIX
 * shell word: close the quote, emit an escaped quote, reopen. Prevents a `'`
 * in an interpolated value (e.g. remoteRepoDir/startCmd) from breaking out of
 * the single-quoted remote command — a correctness break and, once user input
 * reaches here, a command-injection vector.
 */
function escapeSingleQuoted(value: string): string {
  return value.replace(/'/g, `'\\''`)
}

export function buildStartSidecarCommand(opts: {
  session: string
  remoteRepoDir: string
  host: string
  port: number
  startCmd: string
}): string {
  const inner = `cd ${opts.remoteRepoDir} && SLAYZONE_HOST=${opts.host} SLAYZONE_PORT=${opts.port} SLAYZONE_SUPERVISED=1 ${opts.startCmd}`
  return `tmux new-session -d -s ${opts.session} '${escapeSingleQuoted(inner)}'`
}

export function buildHasSessionCommand(session: string): string {
  return `tmux has-session -t ${session}`
}

export function buildKillSessionCommand(session: string): string {
  return `tmux kill-session -t ${session}`
}
