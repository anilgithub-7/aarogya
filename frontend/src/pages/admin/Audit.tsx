import { useState } from 'react'
import {
  ArrowRightLeft,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  ScrollText,
  Trash2,
} from 'lucide-react'
import { PageHeader } from '@/components/layout'
import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Select,
} from '@/components/ui'
import { useAuditLog } from '@/features/dashboard/hooks'
import { errorMessage } from '@/lib/api'
import { formatDate, fromNow } from '@/lib/utils'
import type { AuditEntry } from '@/types/api'

const limits = [50, 100, 200, 500]

const verbIcons: Record<string, React.ReactNode> = {
  CREATE: <Plus className="size-3.5" />,
  UPDATE: <Pencil className="size-3.5" />,
  DELETE: <Trash2 className="size-3.5" />,
  LOGIN: <LogIn className="size-3.5" />,
  LOGOUT: <LogOut className="size-3.5" />,
  ACTION: <ArrowRightLeft className="size-3.5" />,
}

const verbTones: Record<string, 'good' | 'info' | 'critical' | 'neutral' | 'accent'> = {
  CREATE: 'good',
  UPDATE: 'info',
  DELETE: 'critical',
  LOGIN: 'neutral',
  LOGOUT: 'neutral',
  ACTION: 'accent',
}

/**
 * The append-only record of who did what.
 *
 * There is no edit and no delete here, by design — a log that can be corrected
 * is not evidence of anything.
 */
export function AdminAuditPage() {
  const [limit, setLimit] = useState(50)
  const { data, isLoading, error, refetch } = useAuditLog(limit)

  return (
    <>
      <PageHeader
        title="Audit log"
        subtitle="Every change, in the order it happened. Nothing here can be edited or removed."
        actions={
          <Select
            value={limit}
            onChange={(event) => setLimit(Number(event.target.value))}
            aria-label="How many entries"
            wrapperClassName="w-40"
          >
            {limits.map((option) => (
              <option key={option} value={option}>
                Last {option}
              </option>
            ))}
          </Select>
        }
      />

      <Card>
        <CardHeader title="Activity" subtitle="Most recent first" icon={<ScrollText className="size-4" />} />
        <CardBody className="p-0">
          {isLoading ? (
            <div className="p-4">
              <LoadingBlock />
            </div>
          ) : error ? (
            <div className="p-4">
              <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />
            </div>
          ) : (data?.length ?? 0) === 0 ? (
            <EmptyState
              icon={<ScrollText className="size-6" />}
              title="Nothing recorded yet"
              className="py-12"
            />
          ) : (
            <ol className="divide-y divide-line">
              {data?.map((entry) => (
                <Entry key={entry.id} entry={entry} />
              ))}
            </ol>
          )}
        </CardBody>
      </Card>

      <Alert tone="info" className="mt-5" title="What is not in here">
        Reads are not logged — only changes, sign-ins and sign-outs. Logging every
        view would bury the entries that matter under a million rows a day.
      </Alert>
    </>
  )
}

function Entry({ entry }: { entry: AuditEntry }) {
  const [open, setOpen] = useState(false)
  const changes = Object.entries(entry.changes ?? {})

  return (
    <li className="px-4 py-3">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0">
          <Badge tone={verbTones[entry.verb] ?? 'neutral'} icon={verbIcons[entry.verb]}>
            {entry.verb.toLowerCase()}
          </Badge>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-ink">
            <strong className="font-semibold">{entry.actor}</strong>{' '}
            <span className="text-ink-2">{entry.description}</span>
          </p>
          <p className="mt-0.5 text-xs text-ink-3">
            {entry.target ? <span className="text-ink-2">{entry.target}</span> : null}
            {entry.target ? ' · ' : ''}
            <span title={formatDate(entry.created_at, 'd MMM yyyy, HH:mm:ss')}>
              {fromNow(entry.created_at)}
            </span>
            {entry.ip_address ? (
              <>
                {' · '}
                <span className="tabular">{entry.ip_address}</span>
              </>
            ) : null}
          </p>
          {changes.length > 0 ? (
            <>
              <button
                type="button"
                onClick={() => setOpen((current) => !current)}
                className="mt-1.5 text-xs font-medium text-accent hover:underline"
                aria-expanded={open}
              >
                {open ? 'Hide' : `Show ${changes.length} changed ${changes.length === 1 ? 'field' : 'fields'}`}
              </button>
              {open ? (
                <dl className="mt-2 space-y-1 rounded-md border border-line bg-surface-inset px-3 py-2">
                  {changes.map(([field, value]) => (
                    <div key={field} className="flex gap-2 text-xs">
                      <dt className="shrink-0 font-medium text-ink-2">{field}</dt>
                      <dd className="tabular min-w-0 flex-1 break-words text-ink-3">
                        {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </li>
  )
}
