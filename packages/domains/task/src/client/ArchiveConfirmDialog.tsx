import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, Button, Input } from '@slayzone/ui'

export interface WorktreeStatusPreview {
  dirty: boolean
  statusLines: string[]
  diffStat: string
}

export type ArchiveAction =
  | { kind: 'stash' }
  | { kind: 'commit'; message: string }
  | { kind: 'discard' }
  | { kind: 'skip' }

export interface ArchiveConfirmDialogProps {
  open: boolean
  taskTitle: string
  preview: WorktreeStatusPreview | null
  onConfirm: (action: ArchiveAction) => void
  onCancel: () => void
}

export function ArchiveConfirmDialog({ open, taskTitle, preview, onConfirm, onCancel }: ArchiveConfirmDialogProps) {
  const [commitMessage, setCommitMessage] = useState('')
  if (!preview || !preview.dirty) return null

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onCancel() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Archive &ldquo;{taskTitle}&rdquo; &mdash; worktree has uncommitted changes</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <pre className="bg-muted text-muted-foreground p-2 rounded max-h-48 overflow-auto whitespace-pre-wrap font-mono text-xs">
            {preview.statusLines.join('\n')}
          </pre>
          {preview.diffStat && (
            <pre className="bg-muted text-muted-foreground p-2 rounded max-h-32 overflow-auto whitespace-pre-wrap font-mono text-xs">
              {preview.diffStat}
            </pre>
          )}
          <Input placeholder="Commit message (used only for 'Commit')" value={commitMessage} onChange={(e) => setCommitMessage(e.target.value)} />
        </div>
        <DialogFooter className="flex gap-2">
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button variant="outline" onClick={() => onConfirm({ kind: 'stash' })}>Stash</Button>
          <Button variant="outline" disabled={!commitMessage.trim()} onClick={() => onConfirm({ kind: 'commit', message: commitMessage.trim() })}>Commit</Button>
          <Button variant="destructive" onClick={() => onConfirm({ kind: 'discard' })}>Discard</Button>
          <Button variant="outline" onClick={() => onConfirm({ kind: 'skip' })}>Archive anyway</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
