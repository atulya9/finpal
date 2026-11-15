import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { Link } from 'react-router-dom'
import { FileUp, Trash2 } from 'lucide-react'
import { HANDOFF_FILE_EXTENSION, type HandoffPayload } from '@finpal/shared'
import { ToolPageHeader } from '@/components/tools/ToolPageHeader'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { formatInr } from '@/lib/format'
import {
  diffHandoffs,
  importErrorMessage,
  previewHandoff,
  profileRows,
  readHandoffFile,
  taxYearLabel,
  type ImportChange,
} from '@/lib/import-handoff'
import {
  deleteAllImports,
  listImports,
  loadImport,
  saveImport,
  type ImportedRecord,
} from '@/lib/imported-data'
import { METHODOLOGY_PATH } from '@/lib/methodology'
import { cn } from '@/lib/utils'

type Step =
  | { kind: 'pick' }
  | {
      kind: 'preview'
      name: string
      payload: HandoffPayload
      existing: ImportedRecord | null
      changes: ImportChange[]
    }
  | { kind: 'done'; record: ImportedRecord }

function rupees(paise: number): string {
  return formatInr(Math.round(paise / 100))
}

function dateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
}

function plural(n: number, word: string): string {
  return `${n.toLocaleString('en-IN')} ${word}${n === 1 ? '' : 's'}`
}

function changeLine(change: ImportChange): string {
  switch (change.kind) {
    case 'concept':
      return `${change.name}: ${rupees(change.beforePaise)} → ${rupees(change.afterPaise)}`
    case 'profile':
      return `${change.label}: ${change.before} → ${change.after}`
    case 'conceptDetail':
      return `${change.name}: manual amount, note or linked filter changed`
    case 'transactions':
      return change.before === change.after
        ? `Transactions: ${plural(change.after, 'row')} updated`
        : `Transactions: ${change.before.toLocaleString('en-IN')} → ${change.after.toLocaleString('en-IN')}`
    case 'monthlySpend':
      return change.after === 0
        ? 'Monthly spending: the stored months will be removed'
        : change.before === change.after
          ? `Monthly spending: ${plural(change.after, 'month')} updated`
          : `Monthly spending: ${plural(change.before, 'month')} → ${plural(change.after, 'month')}`
    case 'include':
      return change.after === 'totals'
        ? 'Totals only now; the stored transactions will be removed'
        : 'Now includes transactions'
  }
}

export function ImportPage() {
  const [step, setStep] = useState<Step>({ kind: 'pick' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [stored, setStored] = useState<ImportedRecord[] | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const latestPick = useRef(0)

  const refreshStored = useCallback(() => {
    listImports()
      .then(setStored)
      .catch(() => setStored([]))
  }, [])

  useEffect(refreshStored, [refreshStored])

  const startOver = useCallback(() => {
    latestPick.current++
    setBusy(false)
    setConfirmDelete(false)
    setStep({ kind: 'pick' })
    setError(null)
    if (fileInput.current) fileInput.current.value = ''
  }, [])

  const takeFile = useCallback(async (file: File | undefined) => {
    if (!file) return
    // Only the latest pick counts: an earlier, slower read must not replace its preview.
    const token = ++latestPick.current
    setError(null)
    setConfirmDelete(false)
    setBusy(true)
    try {
      const payload = await readHandoffFile(file)
      const existing = await loadImport(payload.taxYear).catch(() => null)
      if (token !== latestPick.current) return
      setStep({
        kind: 'preview',
        name: file.name,
        payload,
        existing,
        changes: existing ? diffHandoffs(existing.payload, payload) : [],
      })
    } catch (e) {
      if (token !== latestPick.current) return
      setError(importErrorMessage(e))
      if (fileInput.current) fileInput.current.value = ''
    } finally {
      if (token === latestPick.current) setBusy(false)
    }
  }, [])

  const onDrop = useCallback(
    (event: DragEvent<HTMLElement>) => {
      event.preventDefault()
      setDragging(false)
      void takeFile(event.dataTransfer.files[0])
    },
    [takeFile],
  )

  const onConfirm = useCallback(async () => {
    if (step.kind !== 'preview' || busy) return
    setError(null)
    setConfirmDelete(false)
    setBusy(true)
    try {
      const record = await saveImport(step.payload)
      setStep({ kind: 'done', record })
      refreshStored()
    } catch {
      setError('Could not save in this browser. Check that site data is allowed, then try again.')
    } finally {
      setBusy(false)
    }
  }, [busy, refreshStored, step])

  const onDeleteAll = useCallback(async () => {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    setConfirmDelete(false)
    try {
      await deleteAllImports()
      // An open preview compared against a record that is now gone.
      setStep((current) =>
        current.kind === 'preview'
          ? { ...current, existing: null, changes: [] }
          : current.kind === 'done'
            ? { kind: 'pick' }
            : current,
      )
    } catch {
      setError('Could not delete the imported data. Close other tabs of this site and try again.')
    } finally {
      refreshStored()
    }
  }, [confirmDelete, refreshStored])

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <ToolPageHeader
        title="Import from the app"
        description="Bring tax totals from the Finpal app into this browser. The file is read here and never uploaded."
      />

      {error ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm"
        >
          {error}
        </p>
      ) : null}

      {step.kind === 'pick' ? (
        <Card>
          <CardHeader>
            <CardTitle>1. Choose the file</CardTitle>
            <CardDescription>
              In the app, open Customize → Send to finpal.site and make a file. Send it to this
              computer, then drop it here.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <label
              htmlFor="handoff-file"
              onDragOver={(event) => {
                event.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={cn(
                'flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-10 text-center text-sm text-muted-foreground transition-colors hover:border-primary/60',
                dragging && 'border-primary bg-primary/5',
              )}
            >
              <FileUp className="size-6" aria-hidden />
              <span>
                Drop a <span className="font-medium text-foreground">{HANDOFF_FILE_EXTENSION}</span>{' '}
                file here, or <span className="font-medium text-primary">choose one</span>
              </span>
            </label>
            <input
              id="handoff-file"
              ref={fileInput}
              type="file"
              accept={HANDOFF_FILE_EXTENSION}
              className="sr-only"
              onChange={(event) => void takeFile(event.target.files?.[0])}
            />
          </CardContent>
        </Card>
      ) : null}

      {step.kind === 'preview' ? (
        <Preview step={step} busy={busy} onConfirm={onConfirm} onCancel={startOver} />
      ) : null}

      {step.kind === 'done' ? (
        <Card>
          <CardHeader>
            <CardTitle>Imported</CardTitle>
            <CardDescription>
              Tax year {taxYearLabel(step.record.taxYear)} is stored in this browser. Delete the
              file from your phone and from wherever you sent it.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Link to="/tools/income-tax" className={buttonVariants({ variant: 'outline' })}>
              Open the income tax calculator
            </Link>
            <Button type="button" variant="ghost" onClick={startOver}>
              Import another file
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Imported data in this browser</CardTitle>
          <CardDescription>
            Stored only in this browser on this device (IndexedDB). Never uploaded.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {stored === null ? (
            <p className="text-sm text-muted-foreground">Checking…</p>
          ) : stored.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing imported yet.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {stored.map((record) => (
                <li key={record.taxYear}>
                  <span className="font-medium">Tax year {taxYearLabel(record.taxYear)}</span>
                  <span className="text-muted-foreground">
                    {' '}
                    · imported from the app on {dateTime(record.importedAt)} ·{' '}
                    {record.payload.include === 'transactions'
                      ? plural(record.payload.transactions.length, 'transaction')
                      : 'totals only'}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={confirmDelete ? 'destructive' : 'outline'}
              size="sm"
              className="gap-1.5"
              disabled={!stored || stored.length === 0}
              onClick={() => void onDeleteAll()}
            >
              <Trash2 className="size-3.5" />
              {confirmDelete ? 'Delete all imported data' : 'Delete imported data'}
            </Button>
            {confirmDelete ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setConfirmDelete(false)}
              >
                Keep it
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Totals are worked out by the app from your own records. Estimate, not tax advice.{' '}
        <Link
          to={METHODOLOGY_PATH}
          className="font-medium text-foreground/80 underline underline-offset-4 hover:text-foreground"
        >
          Assumptions and limits
        </Link>
      </p>
    </div>
  )
}

function Preview({
  step,
  busy,
  onConfirm,
  onCancel,
}: {
  step: Extract<Step, { kind: 'preview' }>
  busy: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const preview = previewHandoff(step.payload)
  const shown = preview.concepts.filter((c) => c.mapped || c.totalPaise > 0)
  return (
    <Card>
      <CardHeader>
        <CardTitle>2. Check and import</CardTitle>
        <CardDescription>
          Tax year {taxYearLabel(preview.taxYear)} · made on {dateTime(preview.createdAt)} ·{' '}
          {preview.include === 'transactions'
            ? plural(preview.transactionCount, 'transaction')
            : 'totals only'}
          {preview.months > 0 ? ` · spending for ${plural(preview.months, 'month')}` : ''}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <section className="space-y-2">
          <h2 className="text-sm font-semibold">Tax profile</h2>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {profileRows(preview.profile).map((row) => (
              <div key={row.label} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd className="font-medium">{row.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="space-y-2">
          <h2 className="text-sm font-semibold">
            Tax concepts{' '}
            <span className="font-normal text-muted-foreground">({shown.length} set up)</span>
          </h2>
          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No concepts are set up in the app for this tax year yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="py-1 pr-3 font-medium">Concept</th>
                    <th className="py-1 pr-3 text-right font-medium">Total</th>
                    <th className="py-1 text-right font-medium">Transactions</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((c) => (
                    <tr key={c.id} className="border-t">
                      <td className="py-1.5 pr-3">
                        {c.name}
                        {c.section ? (
                          <span className="block text-xs text-muted-foreground">{c.section}</span>
                        ) : null}
                      </td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">
                        {rupees(c.totalPaise)}
                        {c.manualPaise > 0 ? (
                          <span className="block text-xs text-muted-foreground">
                            incl. {rupees(c.manualPaise)} added by hand
                          </span>
                        ) : null}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">{c.transactionCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {step.existing ? (
          <section className="space-y-2 rounded-md border bg-muted/40 p-3 text-sm">
            <h2 className="font-semibold">
              Replaces the import from {dateTime(step.existing.importedAt)}
            </h2>
            {step.changes.length === 0 ? (
              <p className="text-muted-foreground">Nothing has changed since then.</p>
            ) : (
              <ul className="list-disc space-y-0.5 pl-5">
                {step.changes.map((change, i) => (
                  <li key={i}>{changeLine(change)}</li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={onConfirm} disabled={busy}>
            {busy ? 'Saving…' : step.existing ? 'Replace and import' : 'Import'}
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
