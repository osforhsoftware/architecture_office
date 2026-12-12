"use client"

import { useState } from "react"
import { Bar, Doughnut, Line, Pie } from "react-chartjs-2"
import type { ChartData, ChartOptions, ScriptableContext } from "chart.js"
import { motion } from "framer-motion"
import {
  ensureChartJsRegistered,
  formatCompactInr,
  getPaletteColor,
  getStatusChartColor,
  useChartTheme,
} from "@/components/charts/chartjs-setup"
import { SECTIONS, formatCurrency } from "@/lib/constants"
import { cn, toSafeNumber } from "@/lib/utils"

ensureChartJsRegistered()

const DEFAULT_STATUS_PREVIEW = [
  "New",
  "Awaiting Assignment",
  "In Progress",
  "Pending Review",
  "Correction Required",
  "Completed",
] as const

function shortenDepartmentName(section: string): string {
  return section
    .replace("Estimation & Construction", "Estimation")
    .replace("Planning & Design", "Planning")
    .replace(" & ", " · ")
}

function ChartModeToggle<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (next: T) => void
}) {
  return (
    <div className="inline-flex items-center rounded-lg border border-border/70 bg-muted/50 p-0.5 text-[11px]">
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={cn(
              "rounded-md px-2 py-0.5 font-medium transition-all",
              active
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

function ChartCard({
  title,
  subtitle,
  action,
  className,
  children,
  delay = 0,
}: {
  title: string
  subtitle?: string
  action?: React.ReactNode
  className?: string
  children: React.ReactNode
  delay?: number
}) {
  return (
    <motion.div
      initial={false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay }}
      className={cn(
        "flex flex-col rounded-xl border border-border/60 bg-card p-5 shadow-premium",
        className,
      )}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {subtitle ? <p className="text-xs text-muted-foreground">{subtitle}</p> : null}
        </div>
        {action}
      </div>
      <div className="flex-1">{children}</div>
    </motion.div>
  )
}

export function DepartmentAnalytics({
  data,
}: {
  data: { section: string; count: number }[]
}) {
  const theme = useChartTheme()
  const [barOrientation, setBarOrientation] = useState<"vertical" | "horizontal">("vertical")
  const [distType, setDistType] = useState<"pie" | "doughnut">("pie")

  const sourceRows =
    data.length > 0
      ? data
      : SECTIONS.map((section) => ({ section, count: 0 }))

  const normalized = [...sourceRows]
    .map((d, index) => ({
      section: d.section,
      short: shortenDepartmentName(d.section),
      count: toSafeNumber(d.count),
      color: getPaletteColor(index),
    }))
    .sort((a, b) => b.count - a.count)

  const total = normalized.reduce((sum, item) => sum + item.count, 0)
  const maxCount = normalized.reduce((max, item) => Math.max(max, item.count), 0)
  const isHorizontal = barOrientation === "horizontal"

  const barChartData: ChartData<"bar"> = {
    labels: normalized.map((d) => d.short),
    datasets: [
      {
        label: "Projects",
        data: normalized.map((d) => d.count),
        backgroundColor: normalized.map((d) => d.color.fill),
        borderColor: normalized.map((d) => d.color.border),
        borderWidth: 2,
        borderRadius: 6,
        maxBarThickness: 42,
      },
    ],
  }

  const barChartOptions: ChartOptions<"bar"> = {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: isHorizontal ? "y" : "x",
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
        callbacks: {
          title: (items) => {
            const idx = items[0]?.dataIndex ?? 0
            return normalized[idx]?.section ?? items[0]?.label ?? ""
          },
          label: (ctx) => {
            const val = Number(ctx.raw ?? 0)
            const pct = total > 0 ? ` (${Math.round((val / total) * 100)}%)` : ""
            return ` Projects: ${val}${pct}`
          },
        },
      },
    },
    scales: isHorizontal
      ? {
          x: {
            beginAtZero: true,
            suggestedMax: maxCount === 0 ? 5 : undefined,
            grid: { color: theme.gridColor },
            border: { display: false },
            ticks: {
              color: theme.tickColor,
              precision: 0,
              font: { size: 11 },
            },
          },
          y: {
            grid: { display: false },
            border: { display: false },
            ticks: {
              color: theme.tickColor,
              font: { size: 11, weight: 500 },
            },
          },
        }
      : {
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: {
              color: theme.tickColor,
              font: { size: 11, weight: 500 },
            },
          },
          y: {
            beginAtZero: true,
            suggestedMax: maxCount === 0 ? 5 : undefined,
            grid: { color: theme.gridColor },
            border: { display: false },
            ticks: {
              color: theme.tickColor,
              precision: 0,
              font: { size: 11 },
            },
          },
        },
  }

  const pieLabels = total > 0 ? normalized.map((d) => d.short) : ["No Active Projects"]
  const pieValues = total > 0 ? normalized.map((d) => d.count) : [1]
  const pieBg = total > 0 ? normalized.map((d) => d.color.fill) : [theme.emptyRingFill]
  const pieBorders =
    total > 0 ? normalized.map((d) => d.color.border) : [theme.emptyRingBorder]

  const pieData: ChartData<"pie"> = {
    labels: pieLabels,
    datasets: [
      {
        label: "Projects",
        data: pieValues,
        backgroundColor: pieBg,
        borderColor: total > 0 ? theme.cardBorderColor : pieBorders,
        borderWidth: 2,
        hoverOffset: total > 0 ? 8 : 0,
      },
    ],
  }

  const doughnutData: ChartData<"doughnut"> = {
    labels: pieLabels,
    datasets: [
      {
        label: "Projects",
        data: pieValues,
        backgroundColor: pieBg,
        borderColor: total > 0 ? theme.cardBorderColor : pieBorders,
        borderWidth: 2,
        hoverOffset: total > 0 ? 8 : 0,
      },
    ],
  }

  const sharedArcPlugins = {
    legend: { display: false },
    tooltip: {
      enabled: total > 0,
      backgroundColor: theme.tooltipBg,
      titleColor: theme.tooltipTitle,
      bodyColor: theme.tooltipBody,
      borderColor: theme.tooltipBorder,
      borderWidth: 1,
      padding: 10,
      cornerRadius: 8,
      callbacks: {
        label: (ctx: { label?: string; raw?: unknown }) => {
          const val = Number(ctx.raw ?? 0)
          const pct = total > 0 ? Math.round((val / total) * 100) : 0
          return ` ${ctx.label}: ${val} (${pct}%)`
        },
      },
    },
  }

  const pieOptions: ChartOptions<"pie"> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: sharedArcPlugins,
  }

  const doughnutOptions: ChartOptions<"doughnut"> = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "62%",
    plugins: sharedArcPlugins,
  }

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <ChartCard
        title="Projects by Department"
        subtitle={isHorizontal ? "Horizontal Bar Chart" : "Department Bar Chart"}
        className="lg:col-span-3"
        delay={0.08}
        action={
          <ChartModeToggle
            value={barOrientation}
            onChange={setBarOrientation}
            options={[
              { value: "vertical", label: "Bar" },
              { value: "horizontal", label: "Horizontal" },
            ]}
          />
        }
      >
        <div className="h-[240px] w-full">
          <Bar key={barOrientation} data={barChartData} options={barChartOptions} />
        </div>
      </ChartCard>

      <ChartCard
        title="Department Distribution"
        subtitle={distType === "pie" ? "Pie Chart share" : "Doughnut Chart share"}
        className="lg:col-span-2"
        delay={0.12}
        action={
          <ChartModeToggle
            value={distType}
            onChange={setDistType}
            options={[
              { value: "pie", label: "Pie" },
              { value: "doughnut", label: "Doughnut" },
            ]}
          />
        }
      >
        <div className="flex h-full flex-col justify-between gap-3">
          <div className="relative mx-auto h-[175px] w-full max-w-[220px]">
            {distType === "pie" ? (
              <Pie data={pieData} options={pieOptions} />
            ) : (
              <>
                <Doughnut data={doughnutData} options={doughnutOptions} />
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xl font-bold tabular-nums">{total}</span>
                  <span className="text-[11px] text-muted-foreground">Projects</span>
                </div>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 border-t border-border/50 pt-2.5">
            {normalized.map((item) => {
              const pct = total > 0 ? Math.round((item.count / total) * 100) : 0
              return (
                <div key={item.section} className="inline-flex items-center gap-1.5 text-xs">
                  <span
                    className="size-2.5 shrink-0 rounded-xs border"
                    style={{
                      backgroundColor: item.color.fill,
                      borderColor: item.color.border,
                    }}
                  />
                  <span className="text-muted-foreground">{item.short}</span>
                  <span className="font-semibold tabular-nums text-foreground">
                    {item.count}
                    {total > 0 ? ` (${pct}%)` : ""}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </ChartCard>
    </div>
  )
}

export function StatusDonutChart({
  data,
}: {
  data: { status: string; count: number }[]
}) {
  const theme = useChartTheme()
  const [chartType, setChartType] = useState<"doughnut" | "pie" | "bar">("doughnut")

  const total = data.reduce((sum, d) => sum + toSafeNumber(d.count), 0)
  const sorted =
    data.length > 0
      ? [...data]
          .map((d) => ({ status: d.status, count: toSafeNumber(d.count) }))
          .sort((a, b) => b.count - a.count)
      : DEFAULT_STATUS_PREVIEW.map((status) => ({ status, count: 0 }))

  const activeSlices = sorted.filter((d) => d.count > 0)
  const labels = total > 0 ? activeSlices.map((d) => d.status) : ["No Projects"]
  const values = total > 0 ? activeSlices.map((d) => d.count) : [1]
  const fills =
    total > 0
      ? activeSlices.map((d, i) => getStatusChartColor(d.status, i).fill)
      : [theme.emptyRingFill]
  const borders =
    total > 0
      ? activeSlices.map((d, i) => getStatusChartColor(d.status, i).border)
      : [theme.emptyRingBorder]

  const arcPlugins = {
    legend: { display: false },
    tooltip: {
      enabled: total > 0,
      backgroundColor: theme.tooltipBg,
      titleColor: theme.tooltipTitle,
      bodyColor: theme.tooltipBody,
      borderColor: theme.tooltipBorder,
      borderWidth: 1,
      padding: 10,
      cornerRadius: 8,
      callbacks: {
        label: (ctx: { label?: string; raw?: unknown }) => {
          const val = Number(ctx.raw ?? 0)
          const pct = total > 0 ? Math.round((val / total) * 100) : 0
          return ` ${ctx.label}: ${val} (${pct}%)`
        },
      },
    },
  }

  const doughnutData: ChartData<"doughnut"> = {
    labels,
    datasets: [
      {
        data: values,
        backgroundColor: fills,
        borderColor: total > 0 ? theme.cardBorderColor : borders,
        borderWidth: 2,
        hoverOffset: total > 0 ? 8 : 0,
      },
    ],
  }

  const pieData: ChartData<"pie"> = {
    labels,
    datasets: [
      {
        data: values,
        backgroundColor: fills,
        borderColor: total > 0 ? theme.cardBorderColor : borders,
        borderWidth: 2,
        hoverOffset: total > 0 ? 8 : 0,
      },
    ],
  }

  const topStatuses = sorted.slice(0, 7)
  const maxBar = topStatuses.reduce((m, s) => Math.max(m, s.count), 0)

  const barData: ChartData<"bar"> = {
    labels: topStatuses.map((d) => d.status),
    datasets: [
      {
        label: "Projects",
        data: topStatuses.map((d) => d.count),
        backgroundColor: topStatuses.map((d, i) => getStatusChartColor(d.status, i).fill),
        borderColor: topStatuses.map((d, i) => getStatusChartColor(d.status, i).border),
        borderWidth: 2,
        borderRadius: 6,
        maxBarThickness: 32,
      },
    ],
  }

  const barOptions: ChartOptions<"bar"> = {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: "y",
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
        beginAtZero: true,
        suggestedMax: maxBar === 0 ? 5 : undefined,
        grid: { color: theme.gridColor },
        border: { display: false },
        ticks: { color: theme.tickColor, precision: 0, font: { size: 11 } },
      },
      y: {
        grid: { display: false },
        border: { display: false },
        ticks: { color: theme.tickColor, font: { size: 11 } },
      },
    },
  }

  return (
    <ChartCard
      title="Status Breakdown"
      subtitle={
        chartType === "doughnut"
          ? "Doughnut distribution"
          : chartType === "pie"
            ? "Pie distribution"
            : "Status Bar Chart"
      }
      delay={0.16}
      action={
        <ChartModeToggle
          value={chartType}
          onChange={setChartType}
          options={[
            { value: "doughnut", label: "Doughnut" },
            { value: "pie", label: "Pie" },
            { value: "bar", label: "Bar" },
          ]}
        />
      }
    >
      {chartType === "bar" ? (
        <div className="h-[225px] w-full">
          <Bar data={barData} options={barOptions} />
        </div>
      ) : (
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="relative mx-auto size-[196px] shrink-0 sm:mx-0">
            {chartType === "doughnut" ? (
              <>
                <Doughnut
                  data={doughnutData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: "66%",
                    plugins: arcPlugins,
                  }}
                />
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-bold tabular-nums">{total}</span>
                  <span className="text-xs text-muted-foreground">Total</span>
                </div>
              </>
            ) : (
              <Pie
                data={pieData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: arcPlugins,
                }}
              />
            )}
          </div>

          <div className="flex-1 space-y-2.5">
            {topStatuses.map((d, idx) => {
              const pct = total > 0 ? Math.round((d.count / total) * 100) : 0
              const color = getStatusChartColor(d.status, idx)
              return (
                <div key={d.status} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2">
                      <span
                        className="size-2.5 shrink-0 rounded-full border"
                        style={{
                          backgroundColor: color.fill,
                          borderColor: color.border,
                        }}
                      />
                      <span className="truncate font-medium text-foreground/90">{d.status}</span>
                    </span>
                    <span className="font-semibold tabular-nums text-foreground">
                      {d.count}
                      <span className="ml-1 font-normal text-muted-foreground">({pct}%)</span>
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: color.solid,
                      }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </ChartCard>
  )
}

export function RevenueTrendChart({
  data,
  currentMonth,
  previousMonth,
}: {
  data: { month: string; revenue: number; projects: number }[]
  currentMonth: number
  previousMonth: number
}) {
  const theme = useChartTheme()
  const [mode, setMode] = useState<"line" | "bar">("line")

  const growth =
    previousMonth > 0
      ? Math.round(((currentMonth - previousMonth) / previousMonth) * 100)
      : currentMonth > 0
        ? 100
        : 0

  const labels = data.map((d) => d.month)
  const revenues = data.map((d) => toSafeNumber(d.revenue))
  const maxRevenue = revenues.reduce((max, r) => Math.max(max, r), 0)

  const lineData: ChartData<"line"> = {
    labels,
    datasets: [
      {
        label: "Revenue",
        data: revenues,
        borderColor: "rgb(54, 162, 235)",
        borderWidth: 2.5,
        tension: 0.35,
        fill: true,
        backgroundColor: (context: ScriptableContext<"line">) => {
          const { ctx, chartArea } = context.chart
          if (!chartArea) return "rgba(54, 162, 235, 0.16)"
          const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom)
          gradient.addColorStop(0, "rgba(54, 162, 235, 0.28)")
          gradient.addColorStop(1, "rgba(54, 162, 235, 0.01)")
          return gradient
        },
        pointRadius: 4,
        pointHoverRadius: 6,
        pointBackgroundColor: theme.pointBg,
        pointBorderColor: "rgb(54, 162, 235)",
        pointBorderWidth: 2,
      },
    ],
  }

  const barData: ChartData<"bar"> = {
    labels,
    datasets: [
      {
        label: "Revenue",
        data: revenues,
        backgroundColor: "rgba(54, 162, 235, 0.72)",
        borderColor: "rgb(54, 162, 235)",
        borderWidth: 2,
        borderRadius: 6,
        maxBarThickness: 36,
      },
    ],
  }

  const sharedScales = {
    x: {
      grid: { display: false },
      border: { display: false },
      ticks: {
        color: theme.tickColor,
        font: { size: 11 },
        maxRotation: 0,
      },
    },
    y: {
      beginAtZero: true,
      suggestedMax: maxRevenue === 0 ? 50_000 : undefined,
      grid: { color: theme.gridColor },
      border: { display: false },
      ticks: {
        color: theme.tickColor,
        font: { size: 11 },
        maxTicksLimit: 6,
        callback: (value: string | number) => formatCompactInr(value),
      },
    },
  }

  const sharedTooltip = {
    backgroundColor: theme.tooltipBg,
    titleColor: theme.tooltipTitle,
    bodyColor: theme.tooltipBody,
    borderColor: theme.tooltipBorder,
    borderWidth: 1,
    padding: 10,
    cornerRadius: 8,
    callbacks: {
      label: (ctx: { dataIndex: number; raw?: unknown }) => {
        const rev = formatCurrency(Number(ctx.raw ?? 0))
        const projCount = toSafeNumber(data[ctx.dataIndex]?.projects)
        return [` Revenue: ${rev}`, ` Paid Projects: ${projCount}`]
      },
    },
  }

  const lineOptions: ChartOptions<"line"> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: sharedTooltip,
    },
    scales: sharedScales,
  }

  const barOptions: ChartOptions<"bar"> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: sharedTooltip,
    },
    scales: sharedScales,
  }

  return (
    <ChartCard
      title="Monthly Revenue"
      subtitle={`${growth >= 0 ? "+" : ""}${growth}% vs last month`}
      delay={0.2}
      action={
        <ChartModeToggle
          value={mode}
          onChange={setMode}
          options={[
            { value: "line", label: "Line" },
            { value: "bar", label: "Bar" },
          ]}
        />
      }
    >
      <div className="mb-4 flex items-end justify-between gap-2">
        <div>
          <p className="text-2xl font-bold tracking-tight tabular-nums">
            {formatCurrency(currentMonth)}
          </p>
          <p className="text-xs text-muted-foreground">This month</p>
        </div>
        <p className="text-sm tabular-nums text-muted-foreground">
          Prev: {formatCurrency(previousMonth)}
        </p>
      </div>

      <div className="h-[195px] w-full">
        {mode === "line" ? (
          <Line data={lineData} options={lineOptions} />
        ) : (
          <Bar data={barData} options={barOptions} />
        )}
      </div>
    </ChartCard>
  )
}

export function MonthlyProjectsVolumeChart({
  data,
}: {
  data: { month: string; created: number; completed: number }[]
}) {
  const theme = useChartTheme()
  const [mode, setMode] = useState<"bar" | "line">("bar")

  const labels = data.map((d) => d.month)
  const createdValues = data.map((d) => toSafeNumber(d.created))
  const completedValues = data.map((d) => toSafeNumber(d.completed))
  const maxVal = Math.max(0, ...createdValues, ...completedValues)

  const sharedScales = {
    x: {
      grid: { display: false },
      border: { display: false },
      ticks: { color: theme.tickColor, font: { size: 11 }, maxRotation: 0 },
    },
    y: {
      beginAtZero: true,
      suggestedMax: maxVal === 0 ? 5 : undefined,
      grid: { color: theme.gridColor },
      border: { display: false },
      ticks: { color: theme.tickColor, precision: 0, font: { size: 11 } },
    },
  }

  const sharedPlugins = {
    legend: {
      display: true,
      position: "top" as const,
      align: "end" as const,
      labels: {
        color: theme.tickColor,
        boxWidth: 12,
        boxHeight: 12,
        useBorderRadius: true,
        borderRadius: 3,
        font: { size: 11, weight: 500 as const },
      },
    },
    tooltip: {
      backgroundColor: theme.tooltipBg,
      titleColor: theme.tooltipTitle,
      bodyColor: theme.tooltipBody,
      borderColor: theme.tooltipBorder,
      borderWidth: 1,
      padding: 10,
      cornerRadius: 8,
    },
  }

  const barData: ChartData<"bar"> = {
    labels,
    datasets: [
      {
        label: "New Intake",
        data: createdValues,
        backgroundColor: "rgba(54, 162, 235, 0.72)",
        borderColor: "rgb(54, 162, 235)",
        borderWidth: 2,
        borderRadius: 5,
        maxBarThickness: 22,
      },
      {
        label: "Completed",
        data: completedValues,
        backgroundColor: "rgba(16, 185, 129, 0.72)",
        borderColor: "rgb(16, 185, 129)",
        borderWidth: 2,
        borderRadius: 5,
        maxBarThickness: 22,
      },
    ],
  }

  const lineData: ChartData<"line"> = {
    labels,
    datasets: [
      {
        label: "New Intake",
        data: createdValues,
        borderColor: "rgb(54, 162, 235)",
        backgroundColor: "rgba(54, 162, 235, 0.14)",
        borderWidth: 2.5,
        tension: 0.35,
        fill: true,
        pointRadius: 3.5,
        pointBackgroundColor: theme.pointBg,
        pointBorderColor: "rgb(54, 162, 235)",
        pointBorderWidth: 2,
      },
      {
        label: "Completed",
        data: completedValues,
        borderColor: "rgb(16, 185, 129)",
        backgroundColor: "rgba(16, 185, 129, 0.12)",
        borderWidth: 2.5,
        tension: 0.35,
        fill: true,
        pointRadius: 3.5,
        pointBackgroundColor: theme.pointBg,
        pointBorderColor: "rgb(16, 185, 129)",
        pointBorderWidth: 2,
      },
    ],
  }

  return (
    <ChartCard
      title="Monthly Project Intake vs Completions"
      subtitle="12-month studio throughput"
      delay={0.14}
      action={
        <ChartModeToggle
          value={mode}
          onChange={setMode}
          options={[
            { value: "bar", label: "Bar" },
            { value: "line", label: "Line" },
          ]}
        />
      }
    >
      <div className="h-[245px] w-full">
        {mode === "bar" ? (
          <Bar
            data={barData}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              interaction: { mode: "index", intersect: false },
              plugins: sharedPlugins,
              scales: sharedScales,
            }}
          />
        ) : (
          <Line
            data={lineData}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              interaction: { mode: "index", intersect: false },
              plugins: sharedPlugins,
              scales: sharedScales,
            }}
          />
        )}
      </div>
    </ChartCard>
  )
}

export function BillingBreakdownChart({
  totalAmount,
  advanceReceived,
  balanceDue,
  paidProjects,
  partialProjects,
  unpaidProjects,
}: {
  totalAmount: number
  advanceReceived: number
  balanceDue: number
  paidProjects: number
  partialProjects: number
  unpaidProjects: number
}) {
  const theme = useChartTheme()
  const [chartType, setChartType] = useState<"doughnut" | "pie">("doughnut")

  const segments = [
    {
      label: "Paid",
      count: toSafeNumber(paidProjects),
      fill: "rgba(16, 185, 129, 0.78)",
      border: "rgb(16, 185, 129)",
      solid: "#10B981",
    },
    {
      label: "Partially Paid",
      count: toSafeNumber(partialProjects),
      fill: "rgba(255, 159, 64, 0.78)",
      border: "rgb(255, 159, 64)",
      solid: "#FF9F40",
    },
    {
      label: "Unpaid",
      count: toSafeNumber(unpaidProjects),
      fill: "rgba(255, 99, 132, 0.78)",
      border: "rgb(255, 99, 132)",
      solid: "#FF6384",
    },
  ]

  const totalCount = segments.reduce((sum, s) => sum + s.count, 0)
  const collectionRate =
    totalAmount > 0 ? Math.min(100, Math.round((advanceReceived / totalAmount) * 100)) : 0

  const labels = totalCount > 0 ? segments.map((s) => s.label) : ["No Billed Projects"]
  const values = totalCount > 0 ? segments.map((s) => s.count) : [1]
  const fills = totalCount > 0 ? segments.map((s) => s.fill) : [theme.emptyRingFill]
  const borders =
    totalCount > 0 ? segments.map(() => theme.cardBorderColor) : [theme.emptyRingBorder]

  const arcPlugins = {
    legend: { display: false },
    tooltip: {
      enabled: totalCount > 0,
      backgroundColor: theme.tooltipBg,
      titleColor: theme.tooltipTitle,
      bodyColor: theme.tooltipBody,
      borderColor: theme.tooltipBorder,
      borderWidth: 1,
      padding: 10,
      cornerRadius: 8,
      callbacks: {
        label: (ctx: { label?: string; raw?: unknown }) => {
          const val = Number(ctx.raw ?? 0)
          const pct = totalCount > 0 ? Math.round((val / totalCount) * 100) : 0
          return ` ${ctx.label}: ${val} projects (${pct}%)`
        },
      },
    },
  }

  return (
    <ChartCard
      title="Billing & Payment Settlement"
      subtitle="Paid vs pending project accounts"
      delay={0.18}
      action={
        <ChartModeToggle
          value={chartType}
          onChange={setChartType}
          options={[
            { value: "doughnut", label: "Doughnut" },
            { value: "pie", label: "Pie" },
          ]}
        />
      }
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="relative mx-auto size-[185px] shrink-0 sm:mx-0">
          {chartType === "doughnut" ? (
            <>
              <Doughnut
                data={{
                  labels,
                  datasets: [
                    {
                      data: values,
                      backgroundColor: fills,
                      borderColor: borders,
                      borderWidth: 2,
                      hoverOffset: totalCount > 0 ? 8 : 0,
                    },
                  ],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  cutout: "66%",
                  plugins: arcPlugins,
                }}
              />
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-bold tabular-nums">{collectionRate}%</span>
                <span className="text-[11px] text-muted-foreground">Collected</span>
              </div>
            </>
          ) : (
            <Pie
              data={{
                labels,
                datasets: [
                  {
                    data: values,
                    backgroundColor: fills,
                    borderColor: borders,
                    borderWidth: 2,
                    hoverOffset: totalCount > 0 ? 8 : 0,
                  },
                ],
              }}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: arcPlugins,
              }}
            />
          )}
        </div>

        <div className="flex-1 space-y-3">
          <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-border/60 bg-muted/30 p-3 text-xs">
            <div>
              <p className="text-muted-foreground">Total Billed</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums">
                {formatCurrency(totalAmount)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Collected</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatCurrency(advanceReceived)}
              </p>
            </div>
            <div className="col-span-2 border-t border-border/50 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Balance Due</span>
                <span className="font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                  {formatCurrency(balanceDue)}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {segments.map((seg) => {
              const pct = totalCount > 0 ? Math.round((seg.count / totalCount) * 100) : 0
              return (
                <div key={seg.label} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2">
                    <span
                      className="size-2.5 rounded-full border"
                      style={{ backgroundColor: seg.fill, borderColor: seg.border }}
                    />
                    <span className="font-medium">{seg.label}</span>
                  </span>
                  <span className="font-semibold tabular-nums">
                    {seg.count}{" "}
                    <span className="font-normal text-muted-foreground">({pct}%)</span>
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </ChartCard>
  )
}

export function DepartmentComparisonChart({
  departments,
}: {
  departments: { section: string; active: number; completed: number; staff: number }[]
}) {
  const theme = useChartTheme()
  const rows =
    departments.length > 0
      ? departments
      : SECTIONS.map((section) => ({ section, active: 0, completed: 0, staff: 0 }))

  const labels = rows.map((r) => shortenDepartmentName(r.section))
  const activeVals = rows.map((r) => toSafeNumber(r.active))
  const completedVals = rows.map((r) => toSafeNumber(r.completed))
  const staffVals = rows.map((r) => toSafeNumber(r.staff))
  const maxVal = Math.max(0, ...activeVals, ...completedVals, ...staffVals)

  const chartData: ChartData<"bar"> = {
    labels,
    datasets: [
      {
        label: "Active Projects",
        data: activeVals,
        backgroundColor: "rgba(54, 162, 235, 0.75)",
        borderColor: "rgb(54, 162, 235)",
        borderWidth: 2,
        borderRadius: 5,
        maxBarThickness: 24,
      },
      {
        label: "Completed",
        data: completedVals,
        backgroundColor: "rgba(16, 185, 129, 0.75)",
        borderColor: "rgb(16, 185, 129)",
        borderWidth: 2,
        borderRadius: 5,
        maxBarThickness: 24,
      },
      {
        label: "Team Staff",
        data: staffVals,
        backgroundColor: "rgba(153, 102, 255, 0.72)",
        borderColor: "rgb(153, 102, 255)",
        borderWidth: 2,
        borderRadius: 5,
        maxBarThickness: 24,
      },
    ],
  }

  const options: ChartOptions<"bar"> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index", intersect: false },
    plugins: {
      legend: {
        display: true,
        position: "top",
        align: "end",
        labels: {
          color: theme.tickColor,
          boxWidth: 12,
          boxHeight: 12,
          useBorderRadius: true,
          borderRadius: 3,
          font: { size: 11, weight: 500 },
        },
      },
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
        ticks: { color: theme.tickColor, font: { size: 11, weight: 500 } },
      },
      y: {
        beginAtZero: true,
        suggestedMax: maxVal === 0 ? 5 : undefined,
        grid: { color: theme.gridColor },
        border: { display: false },
        ticks: { color: theme.tickColor, precision: 0, font: { size: 11 } },
      },
    },
  }

  return (
    <ChartCard
      title="Department Workload & Capacity"
      subtitle="Active vs completed projects and assigned staff"
      delay={0.22}
    >
      <div className="h-[245px] w-full">
        <Bar data={chartData} options={options} />
      </div>
    </ChartCard>
  )
}

export function ProjectTypesChart({
  data,
}: {
  data: { type: string; count: number }[]
}) {
  const theme = useChartTheme()
  const [chartType, setChartType] = useState<"pie" | "doughnut">("pie")

  const defaultTypes = ["Residential", "Commercial", "Industrial", "Renovation"]
  const normalized =
    data.length > 0
      ? data.map((d, i) => ({
          type: d.type,
          count: toSafeNumber(d.count),
          color: getPaletteColor(i),
        }))
      : defaultTypes.map((type, i) => ({
          type,
          count: 0,
          color: getPaletteColor(i),
        }))

  const total = normalized.reduce((sum, item) => sum + item.count, 0)
  const labels = total > 0 ? normalized.map((d) => d.type) : ["No Projects"]
  const values = total > 0 ? normalized.map((d) => d.count) : [1]
  const fills = total > 0 ? normalized.map((d) => d.color.fill) : [theme.emptyRingFill]
  const borders =
    total > 0 ? normalized.map(() => theme.cardBorderColor) : [theme.emptyRingBorder]

  const plugins = {
    legend: { display: false },
    tooltip: {
      enabled: total > 0,
      backgroundColor: theme.tooltipBg,
      titleColor: theme.tooltipTitle,
      bodyColor: theme.tooltipBody,
      borderColor: theme.tooltipBorder,
      borderWidth: 1,
      padding: 10,
      cornerRadius: 8,
      callbacks: {
        label: (ctx: { label?: string; raw?: unknown }) => {
          const val = Number(ctx.raw ?? 0)
          const pct = total > 0 ? Math.round((val / total) * 100) : 0
          return ` ${ctx.label}: ${val} (${pct}%)`
        },
      },
    },
  }

  return (
    <ChartCard
      title="Project Categories"
      subtitle="Portfolio mix by building type"
      delay={0.24}
      action={
        <ChartModeToggle
          value={chartType}
          onChange={setChartType}
          options={[
            { value: "pie", label: "Pie" },
            { value: "doughnut", label: "Doughnut" },
          ]}
        />
      }
    >
      <div className="flex h-full flex-col justify-between gap-4">
        <div className="relative mx-auto h-[185px] w-full max-w-[210px]">
          {chartType === "pie" ? (
            <Pie
              data={{
                labels,
                datasets: [
                  {
                    data: values,
                    backgroundColor: fills,
                    borderColor: borders,
                    borderWidth: 2,
                    hoverOffset: total > 0 ? 8 : 0,
                  },
                ],
              }}
              options={{ responsive: true, maintainAspectRatio: false, plugins }}
            />
          ) : (
            <>
              <Doughnut
                data={{
                  labels,
                  datasets: [
                    {
                      data: values,
                      backgroundColor: fills,
                      borderColor: borders,
                      borderWidth: 2,
                      hoverOffset: total > 0 ? 8 : 0,
                    },
                  ],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  cutout: "64%",
                  plugins,
                }}
              />
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-bold tabular-nums">{total}</span>
                <span className="text-[11px] text-muted-foreground">Total</span>
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 border-t border-border/50 pt-2.5">
          {normalized.map((item) => {
            const pct = total > 0 ? Math.round((item.count / total) * 100) : 0
            return (
              <div key={item.type} className="inline-flex items-center gap-1.5 text-xs">
                <span
                  className="size-2.5 shrink-0 rounded-xs border"
                  style={{
                    backgroundColor: item.color.fill,
                    borderColor: item.color.border,
                  }}
                />
                <span className="text-muted-foreground">{item.type}</span>
                <span className="font-semibold tabular-nums text-foreground">
                  {item.count}
                  {total > 0 ? ` (${pct}%)` : ""}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </ChartCard>
  )
}
