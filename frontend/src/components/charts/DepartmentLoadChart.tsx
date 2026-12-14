import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartFrame, ChartTooltip } from './ChartFrame'
import { axisProps, useChartTheme } from './theme'
import { EmptyState, TBody, TD, TH, THead, TR, Table } from '@/components/ui'
import type { DepartmentLoad } from '@/types/api'

/**
 * Today's load per department — one measure, so one hue.
 *
 * Darker means busier: the department's own brand colour is deliberately not
 * used here, because colour is carrying magnitude on this chart and an identity
 * hue would fight it. Identity lives in the axis label.
 */
export function DepartmentLoadChart({ data }: { data: DepartmentLoad[] }) {
  const palette = useChartTheme()

  // A department with no tokens draws a zero-width bar, which reads as a glitch.
  // They stay in the table view, where "0" is a real answer.
  const rows = data
    .filter((row) => row.tokens > 0)
    .map((row) => ({ ...row, value: row.tokens }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8)

  const max = Math.max(1, ...rows.map((row) => row.value))

  if (rows.length === 0) {
    return (
      <ChartFrame title="Department load today" subtitle="Tokens issued so far">
        <EmptyState title="No tokens issued today yet" />
      </ChartFrame>
    )
  }

  /** Quiet→loud by value, straight off the sequential ramp. */
  function shade(value: number) {
    const steps = palette.sequential
    const index = Math.min(steps.length - 1, Math.round((value / max) * (steps.length - 1)))
    return steps[index]
  }

  return (
    <ChartFrame
      title="Department load today"
      subtitle="Tokens issued so far, busiest first"
      height={Math.max(220, rows.length * 38)}
      note="Darker bars are busier departments. Counts are tokens issued today, not appointments booked — a patient who never checked in is not here."
      table={
        <Table>
          <THead>
            <TR>
              <TH>Department</TH>
              <TH numeric>Tokens</TH>
              <TH numeric>Waiting</TH>
              <TH numeric>Seen</TH>
              <TH numeric>Booked</TH>
            </TR>
          </THead>
          <TBody>
            {data.map((row) => (
              <TR key={row.id}>
                <TD>{row.name}</TD>
                <TD numeric>{row.tokens}</TD>
                <TD numeric>{row.waiting}</TD>
                <TD numeric>{row.completed}</TD>
                <TD numeric>{row.booked}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          layout="vertical"
          margin={{ top: 4, right: 36, bottom: 4, left: 8 }}
          barCategoryGap="28%"
        >
          <CartesianGrid stroke={palette.grid} horizontal={false} />
          <XAxis type="number" {...axisProps(palette)} allowDecimals={false} />
          <YAxis
            type="category"
            dataKey="code"
            {...axisProps(palette)}
            width={62}
            tick={{ fill: palette.ink, fontSize: 11 }}
          />
          <Tooltip
            cursor={{ fill: palette.grid, opacity: 0.45 }}
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as (typeof rows)[number] | undefined
              return (
                <ChartTooltip
                  active={active}
                  label={row?.name}
                  rows={
                    row
                      ? [
                          { name: 'Tokens today', value: row.tokens, color: shade(row.value) },
                          { name: 'Waiting now', value: row.waiting, color: palette.warning },
                          { name: 'Seen', value: row.completed, color: palette.good },
                        ]
                      : []
                  }
                />
              )
            }}
          />
          <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={26}>
            {rows.map((row) => (
              <Cell key={row.id} fill={shade(row.value)} />
            ))}
            <LabelList
              dataKey="value"
              position="right"
              offset={8}
              fill={palette.ink}
              fontSize={11}
              fontWeight={600}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}
