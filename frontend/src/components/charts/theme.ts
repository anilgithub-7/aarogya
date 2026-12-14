import { useEffect, useState } from 'react'
import { useUI } from '@/stores/ui'
import { cssVar } from '@/lib/utils'

/**
 * Chart colours, read from the stylesheet rather than hard-coded in TS.
 *
 * The series ramp is re-stepped for dark mode in `styles/index.css` — it is not
 * an automatic inversion of the light values — so the only correct source is the
 * computed custom property, re-read whenever the theme flips.
 */
export interface ChartTheme {
  series: [string, string, string, string]
  sequential: string[]
  grid: string
  axis: string
  ink: string
  surface: string
  good: string
  warning: string
  critical: string
  serious: string
  info: string
  accent: string
}

function read(): ChartTheme {
  return {
    series: [
      cssVar('--series-1', '#257de0'),
      cssVar('--series-2', '#f47230'),
      cssVar('--series-3', '#00b894'),
      cssVar('--series-4', '#f2a600'),
    ],
    sequential: [1, 2, 3, 4, 5, 6, 7].map((step) => cssVar(`--seq-${step}`, '#257de0')),
    grid: cssVar('--grid', '#e7eaee'),
    axis: cssVar('--axis', '#c2cad2'),
    ink: cssVar('--chart-ink', '#4a5b6d'),
    surface: cssVar('--surface', '#ffffff'),
    good: cssVar('--good', '#0aac23'),
    warning: cssVar('--warning', '#fbb315'),
    critical: cssVar('--critical', '#dc3c3d'),
    serious: cssVar('--serious', '#f18a59'),
    info: cssVar('--info', '#257de0'),
    accent: cssVar('--accent', '#6938ef'),
  }
}

export function useChartTheme(): ChartTheme {
  const theme = useUI((state) => state.theme)
  const [palette, setPalette] = useState<ChartTheme>(read)

  useEffect(() => {
    // The class flip and the repaint are not in the same frame; wait one out so
    // the computed values read back are the new mode's, not the old mode's.
    const id = requestAnimationFrame(() => setPalette(read()))
    return () => cancelAnimationFrame(id)
  }, [theme])

  return palette
}

/** Axis and grid props every chart shares, so no two charts drift apart. */
export function axisProps(palette: ChartTheme) {
  return {
    stroke: palette.axis,
    tick: { fill: palette.ink, fontSize: 11 },
    tickLine: false,
    axisLine: { stroke: palette.axis },
  } as const
}
