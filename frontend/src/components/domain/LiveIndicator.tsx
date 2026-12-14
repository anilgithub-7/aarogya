import { Radio, WifiOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { SocketStatus } from '@/lib/ws'

/**
 * Tells the truth about the connection.
 *
 * When the socket is down the screen still updates by polling, so the honest
 * label is "updating every 30s" rather than hiding the degradation or implying
 * the data is live when it is a little behind.
 */
export function LiveIndicator({
  status,
  className,
}: {
  status: SocketStatus
  className?: string
}) {
  if (status === 'open') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-2 rounded-full bg-good-soft px-2.5 py-1 text-[0.75rem] font-semibold text-good-ink',
          className,
        )}
      >
        <span className="pulse-dot grid size-2 place-items-center rounded-full bg-good" />
        Live
      </span>
    )
  }

  if (status === 'connecting') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-2 rounded-full bg-warning-soft px-2.5 py-1 text-[0.75rem] font-semibold text-warning-ink',
          className,
        )}
      >
        <Radio className="size-3 animate-pulse" />
        Connecting
      </span>
    )
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 rounded-full bg-surface-3 px-2.5 py-1 text-[0.75rem] font-semibold text-ink-3',
        className,
      )}
      title="The live connection dropped. The page keeps refreshing on a timer."
    >
      <WifiOff className="size-3" />
      Updating every 30s
    </span>
  )
}
