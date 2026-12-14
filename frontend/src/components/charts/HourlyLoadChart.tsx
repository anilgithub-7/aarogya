import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartFrame, ChartTooltip } from './ChartFrame'
import { axisProps, useChartTheme } from './theme'
import { EmptyState, TBody, TD, TH, THead, TR, Table } from '@/components/ui'
import type { HourlyLoad } from '@/types/api'

/**
 * When in the day the hospital fills up.
 *
 * Averaged over the period rather than a single day, so one unusual Tuesday
 * cannot be mistaken for a staffing pattern.
 */
export function HourlyLoadChart({ data }: { data: HourlyLoad[] }) {
  const palette = useChartTheme()
  const rows = data.filter((row) => row.appointments > 0)

  if (rows.length === 0) {
    return (
      <ChartFrame title="Busiest hours" subtitle="Appointments per hour, averaged">
        <EmptyState title="Not enough history yet" />
      </ChartFrame>
    )
  }

  return (
    <ChartFrame
      title="Busiest hours"
      subtitle="Average appointments per hour across the period"
      height={240}
      note="Use this for staffing the front desk, not for judging a single day — it is an average over the whole period."
      table={
        <Table>
          <THead>
            <TR>
              <TH>Hour</TH>
              <TH numeric>Appointments</TH>
              <TH numeric>Per day</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((row) => (
              <TR key={row.hour}>
                <TD>{row.label}</TD>
                <TD numeric>{row.appointments}</TD>
                <TD numeric>{row.average_per_day.toFixed(1)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 4, left: -18 }} barCategoryGap="20%">
          <CartesianGrid stroke={palette.grid} vertical={false} />
          <XAxis dataKey="label" {...axisProps(palette)} interval="preserveStartEnd" />
          <YAxis {...axisProps(palette)} width={44} tickFormatter={(value) => String(value)} />
          <Tooltip
            cursor={{ fill: palette.grid, opacity: 0.45 }}
            content={({ active, label, payload }) => {
              const row = payload?.[0]?.payload as HourlyLoad | undefined
              return (
                <ChartTooltip
                  active={active}
                  label={label}
                  rows={
                    row
                      ? [
                          { name: 'Appointments', value: row.appointments, color: palette.series[0] },
                          {
                            name: 'Average per day',
                            value: row.average_per_day.toFixed(1),
                            color: palette.series[0],
                          },
                        ]
                      : []
                  }
                />
              )
            }}
          />
          <Bar
            dataKey="average_per_day"
            name="Average per day"
            fill={palette.series[0]}
            radius={[4, 4, 0, 0]}
            maxBarSize={34}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}
