import {
  AlertTriangle,
  Ban,
  CalendarCheck,
  CheckCircle2,
  Clock,
  DoorOpen,
  Hourglass,
  LogOut,
  Megaphone,
  SkipForward,
  Stethoscope,
  UserX,
} from 'lucide-react'
import { Badge } from '@/components/ui'
import type { AppointmentStatus, Priority, QueueStatus } from '@/types/api'

/**
 * Status always carries an icon and a word, never colour alone — a colourblind
 * user and a greyscale printout must both read the same thing.
 */

const appointment: Record<
  AppointmentStatus,
  { label: string; tone: Parameters<typeof Badge>[0]['tone']; icon: React.ReactNode }
> = {
  PENDING: { label: 'Awaiting confirmation', tone: 'warning', icon: <Hourglass className="size-3" /> },
  CONFIRMED: { label: 'Confirmed', tone: 'info', icon: <CalendarCheck className="size-3" /> },
  CHECKED_IN: { label: 'Checked in', tone: 'accent', icon: <DoorOpen className="size-3" /> },
  IN_PROGRESS: { label: 'In consultation', tone: 'accent', icon: <Stethoscope className="size-3" /> },
  COMPLETED: { label: 'Completed', tone: 'good', icon: <CheckCircle2 className="size-3" /> },
  CANCELLED: { label: 'Cancelled', tone: 'neutral', icon: <Ban className="size-3" /> },
  NO_SHOW: { label: 'No show', tone: 'critical', icon: <UserX className="size-3" /> },
}

const queue: Record<
  QueueStatus,
  { label: string; tone: Parameters<typeof Badge>[0]['tone']; icon: React.ReactNode }
> = {
  WAITING: { label: 'Waiting', tone: 'warning', icon: <Clock className="size-3" /> },
  CALLED: { label: 'Called', tone: 'info', icon: <Megaphone className="size-3" /> },
  IN_CONSULTATION: { label: 'In consultation', tone: 'accent', icon: <Stethoscope className="size-3" /> },
  COMPLETED: { label: 'Seen', tone: 'good', icon: <CheckCircle2 className="size-3" /> },
  SKIPPED: { label: 'Skipped', tone: 'serious', icon: <SkipForward className="size-3" /> },
  LEFT: { label: 'Left', tone: 'neutral', icon: <LogOut className="size-3" /> },
}

export function AppointmentStatusBadge({ status }: { status: AppointmentStatus }) {
  const config = appointment[status]
  if (!config) return <Badge>{status}</Badge>
  return (
    <Badge tone={config.tone} icon={config.icon}>
      {config.label}
    </Badge>
  )
}

export function QueueStatusBadge({ status }: { status: QueueStatus }) {
  const config = queue[status]
  if (!config) return <Badge>{status}</Badge>
  return (
    <Badge tone={config.tone} icon={config.icon}>
      {config.label}
    </Badge>
  )
}

/** Normal priority is the default and gets no badge — only exceptions are marked. */
export function PriorityBadge({ priority }: { priority: Priority }) {
  if (priority === 0) return null
  if (priority === 1) {
    return (
      <Badge tone="serious" icon={<AlertTriangle className="size-3" />}>
        Urgent
      </Badge>
    )
  }
  return (
    <Badge tone="critical" icon={<AlertTriangle className="size-3" />}>
      Emergency
    </Badge>
  )
}
