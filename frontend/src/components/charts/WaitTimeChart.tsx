import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartFrame, ChartTooltip, type LegendItem } from './ChartFrame'
import { axisProps, useChartTheme } from './theme'
import { EmptyState, TBody, TD, TH, THead, TR, Table } from '@/components/ui'
import { formatMinutes } from '@/lib/utils'
import type { WaitPoint } from '@/types/api'

/**
 * Median and mean waiting time, on one scale.
 *
 * Both are minutes, so they share an axis — and the gap between them is the
 * point: a mean far above the median says a few very long waits are hiding
 * inside an acceptable-looking average.
 */
export function WaitTimeChart({ data }: { data: WaitPoint[] }) {
  const palette = useChartTheme()

  const rows = data.filter((point) => point.patients > 0)

  const legend: LegendItem[] = [
    { label: 'Median wait', color: palette.series[0], kind: 'line' },
    { label: 'Mean wait', color: palette.series[1], kind: 'line' },
  ]

  if (rows.length === 0) {
    return (
      <ChartFrame title="Waiting time" subtitle="Median against mean, in minutes">
        <EmptyState
          title="No one has waited yet in this period"
          description="Wait times appear once patients have been through a queue."
        />
      </ChartFrame>
    )
  }

  return (
    <ChartFrame
      title="Waiting time"
      subtitle="Median against mean, in minutes"
      legend={legend}
      height={260}
      note="The median is the honest headline — half of patients waited less than this. A mean well above it means a handful of very long waits."
      table={
        <Table>
          <THead>
            <TR>
              <TH>Day</TH>
              <TH numeric>Patients</TH>
              <TH numeric>Median</TH>
              <TH numeric>Mean</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((row) => (
              <TR key={row.date}>
                <TD>{row.label}</TD>
                <TD numeric>{row.patients}</TD>
                <TD numeric>{formatMinutes(row.median_wait)}</TD>
                <TD numeric>{formatMinutes(row.average_wait)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 10, right: 16, bottom: 4, left: -16 }}>
          <CartesianGrid stroke={palette.grid} vertical={false} />
          <XAxis dataKey="label" {...axisProps(palette)} interval="preserveStartEnd" />
          <YAxis
            {...axisProps(palette)}
            width={44}
            allowDecimals={false}
            tickFormatter={(value) => `${value}m`}
          />
          <Tooltip
            cursor={{ stroke: palette.axis, strokeWidth: 1 }}
            content={({ active, label, payload }) => (
              <ChartTooltip
                active={active}
                label={label}
                rows={(payload ?? []).map((item) => ({
                  name: String(item.name),
                  value: formatMinutes(Number(item.value ?? 0)),
                  color: String(item.color ?? palette.ink),
                }))}
              />
            )}
          />
          <Line
            type="monotone"
            dataKey="median_wait"
            name="Median wait"
            stroke={palette.series[0]}
            strokeWidth={2}
            dot={{ r: 3, strokeWidth: 0, fill: palette.series[0] }}
            activeDot={{ r: 5, stroke: palette.surface, strokeWidth: 2 }}
            connectNulls
          />
          <Line
            type="monotone"
            dataKey="average_wait"
            name="Mean wait"
            stroke={palette.series[1]}
            strokeWidth={2}
            strokeDasharray="5 3"
            dot={{ r: 3, strokeWidth: 0, fill: palette.series[1] }}
            activeDot={{ r: 5, stroke: palette.surface, strokeWidth: 2 }}
            connectNulls
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}
