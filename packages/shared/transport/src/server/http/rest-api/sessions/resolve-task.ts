import type { Express } from 'express'
import type { RestApiDeps } from '../types'

// TODO(upstream): STUB. The real implementation was never committed — commit
// 9eadd7e6 ("feat(fork): wire Convex/GitHub auth") added the import + call for
// `registerResolveSessionTaskRoute` in rest-api/index.ts but forgot to `git add`
// this file. It is missing from debuglebowski/slayzone@main too (not a fork sync
// gap), so origin/main does not typecheck. This stub restores a green baseline
// so unrelated work can proceed; it registers the route as Not Implemented.
// Replace with the real handler once debuglebowski restores it upstream.
export function registerResolveSessionTaskRoute(app: Express, _deps: RestApiDeps): void {
  app.all('/api/sessions/resolve-task', (_req, res) => {
    res.status(501).json({ error: 'resolve-task route not implemented (missing upstream)' })
  })
}
