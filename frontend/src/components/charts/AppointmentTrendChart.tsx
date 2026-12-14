import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartFrame, ChartTooltip, type LegendItem } from './ChartFrame'
import { axisProps, useChartTheme } from './theme'
import { TBody, TD, TH, THead, TR, Table } from '@/components/ui'
import { EmptyState } from '@/components/ui'
import type { TrendPoint } from '@/types/api'

/**
 * How each day's bookings ended up.
 *
 * Segments, not four overlapping lines: completed + cancelled + no-show + still
 * open is exactly the day's total, so a stacked bar states a true decomposition
 * and the column height doubles as the booking volume. Four lines would have
 * `total` tracing the sum of the other three — the same number drawn twice.
 */
export function AppointmentTrendChart({ data }: { data: TrendPoint[] }) {
  const palette = useChartTheme()

  const rows = data.map((point) => ({
    ...point,
    // Booked but not yet resolved: pending, confirmed, checked in, in progress.
    open: Math.max(0, point.total - point.completed - point.cancelled - point.no_show),
  }))

  const series = [
    { key: 'completed', name: 'Completed', color: palette.series[0] },
    { key: 'open', name: 'Still open', color: palette.series[2] },
    { key: 'cancelled', name: 'Cancelled', color: palette.series[3] },
    { key: 'no_show', name: 'No show', color: palette.series[1] },
  ] as const

  const legend: LegendItem[] = series.map((item) => ({ label: item.name, color: item.color }))

  if (rows.length === 0) {
    return (
      <ChartFrame title="Appointments by day" subtitle="How each day resolved">
        <EmptyState title="No appointments in this period" />
      </ChartFrame>
    )
  }

  return (
    <ChartFrame
      title="Appointments by day"
      subtitle="Each column is one day's bookings, split by how they ended"
      legend={legend}
      height={280}
      note="“Still open” covers appointments that are booked, confirmed, checked in or in consultation — they have not resolved yet, so they are not yet a completion or a cancellation."
      table={
        <Table>
          <THead>
            <TR>
              <TH>Day</TH>
              <TH numeric>Booked</TH>
              <TH numeric>Completed</TH>
              <TH numeric>Still open</TH>
              <TH numeric>Cancelled</TH>
              <TH numeric>No show</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((row) => (
              <TR key={row.date}>
                <TD>{row.label}</TD>
                <TD numeric>{row.total}</TD>
                <TD numeric>{row.completed}</TD>
                <TD numeric>{row.open}</TD>
                <TD numeric>{row.cancelled}</TD>
                <TD numeric>{row.no_show}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 4, left: -16 }} barCategoryGap="22%">
          <CartesianGrid stroke={palette.grid} vertical={false} />
          <XAxis dataKey="label" {...axisProps(palette)} interval="preserveStartEnd" />
          <YAxis {...axisProps(palette)} allowDecimals={false} width={44} />
          <Tooltip
            cursor={{ fill: palette.grid, opacity: 0.45 }}
            content={({ active, label, payload }) => (
              <ChartTooltip
                active={active}
                label={label}
                rows={(payload ?? [])
                  .slice()
                  .reverse()
                  .map((item) => ({
                    name: String(item.name),
                    value: Number(item.value ?? 0),
                    color: String(item.color ?? palette.ink),
                  }))}
              />
            )}
          />
          {series.map((item, index) => (
            <Bar
              key={item.key}
              dataKey={item.key}
              name={item.name}
              stackId="day"
              fill={item.color}
              /* A 2px ring in the surface colour keeps touching segments from
                 reading as one block. */
              stroke={palette.surface}
              strokeWidth={2}
              radius={index === series.length - 1 ? [4, 4, 0, 0] : 0}
              maxBarSize={44}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}
