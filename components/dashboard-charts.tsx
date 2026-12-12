"use client"

import { Bar, Doughnut } from "react-chartjs-2"
import {
  ensureChartJsRegistered,
  getPaletteColor,
  getStatusChartColor,
  useChartTheme,
} from "@/components/charts/chartjs-setup"
import { SECTIONS } from "@/lib/constants"
import { toSafeNumber } from "@/lib/utils"

ensureChartJsRegistered()

export function SectionBarChart({
  data,
}: {
  data: { section: string; count: number }[]
}) {
  const theme = useChartTheme()
  const rows =
    data.length > 0 ? data : SECTIONS.map((section) => ({ section, count: 0 }))
  const maxVal = rows.reduce((m, r) => Math.max(m, toSafeNumber(r.count)), 0)

  return (
    <div className="h-[240px] w-full">
      <Bar
        data={{
          labels: rows.map((d) => d.section.split(" ")[0]),
          datasets: [
            {
              label: "Projects",
              data: rows.map((d) => toSafeNumber(d.count)),
              backgroundColor: rows.map((_, i) => getPaletteColor(i).fill),
              borderColor: rows.map((_, i) => getPaletteColor(i).border),
              borderWidth: 2,
              borderRadius: 6,
              maxBarThickness: 40,
            },
          ],
        }}
        options={{
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: theme.tooltipBg,
              titleColor: theme.tooltipTitle,
              bodyColor: theme.tooltipBody,
              borderColor: theme.tooltipBorder,
              borderWidth: 1,
              padding: 10,
              cornerRadius: 8,
            },
          },
          scales: {
            x: {
              grid: { display: false },
              border: { display: false },
              ticks: { color: theme.tickColor, font: { size: 12 } },
            },
            y: {
              beginAtZero: true,
              suggestedMax: maxVal === 0 ? 5 : undefined,
              grid: { color: theme.gridColor },
              border: { display: false },
              ticks: { color: theme.tickColor, precision: 0, font: { size: 12 } },
            },
          },
        }}
      />
    </div>
  )
}

export function StatusPieChart({
  data,
}: {
  data: { status: string; count: number }[]
}) {
  const theme = useChartTheme()
  const total = data.reduce((sum, d) => sum + toSafeNumber(d.count), 0)

  return (
    <div className="h-[240px] w-full">
      <Doughnut
        data={{
          labels: total > 0 ? data.map((d) => d.status) : ["No Projects"],
          datasets: [
            {
              data: total > 0 ? data.map((d) => toSafeNumber(d.count)) : [1],
              backgroundColor:
                total > 0
                  ? data.map((d, i) => getStatusChartColor(d.status, i).fill)
                  : [theme.emptyRingFill],
              borderColor:
                total > 0
                  ? data.map(() => theme.cardBorderColor)
                  : [theme.emptyRingBorder],
              borderWidth: 2,
              hoverOffset: total > 0 ? 8 : 0,
            },
          ],
        }}
        options={{
          responsive: true,
          maintainAspectRatio: false,
          cutout: "58%",
          plugins: {
            legend: {
              display: total > 0,
              position: "bottom",
              labels: { color: theme.tickColor, boxWidth: 10, font: { size: 11 } },
            },
            tooltip: {
              enabled: total > 0,
              backgroundColor: theme.tooltipBg,
              titleColor: theme.tooltipTitle,
              bodyColor: theme.tooltipBody,
              borderColor: theme.tooltipBorder,
              borderWidth: 1,
              padding: 10,
              cornerRadius: 8,
            },
          },
        }}
      />
    </div>
  )
}
