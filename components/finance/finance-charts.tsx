"use client"

import { Bar, Doughnut, Line, Pie } from "react-chartjs-2"
import type { ScriptableContext } from "chart.js"
import {
  ensureChartJsRegistered,
  formatCompactInr,
  getPaletteColor,
  useChartTheme,
} from "@/components/charts/chartjs-setup"
import { formatCurrency } from "@/lib/constants"
import type { FinanceChartPoint } from "@/lib/finance/types"
import { toSafeNumber } from "@/lib/utils"

ensureChartJsRegistered()

type FinanceChartBundle = {
  monthlyIncomeExpense: FinanceChartPoint[]
  expenseByCategory: FinanceChartPoint[]
  incomeByCategory: FinanceChartPoint[]
  projectProfit: FinanceChartPoint[]
  cashFlow: FinanceChartPoint[]
  paymentMethods: FinanceChartPoint[]
}

function ChartCard({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  children: React.ReactNode
}) {
  return (
    <div className="rounded-xl border border-border/60 bg-card p-5 shadow-premium">
      <div className="mb-4">
        <h3 className="text-sm font-semibold">{title}</h3>
        {subtitle ? <p className="text-xs text-muted-foreground">{subtitle}</p> : null}
      </div>
      {children}
    </div>
  )
}

function buildArcDataset(
  points: FinanceChartPoint[],
  theme: ReturnType<typeof useChartTheme>,
) {
  const normalized = points.map((p, i) => ({
    name: p.name ?? p.label ?? `Item ${i + 1}`,
    value: toSafeNumber(p.value),
    fill: p.color ?? getPaletteColor(i).fill,
    border: p.color ?? getPaletteColor(i).border,
  }))
  const total = normalized.reduce((sum, item) => sum + item.value, 0)

  return {
    total,
    labels: total > 0 ? normalized.map((p) => p.name) : ["No Records"],
    values: total > 0 ? normalized.map((p) => p.value) : [1],
    fills: total > 0 ? normalized.map((p) => p.fill) : [theme.emptyRingFill],
    borders:
      total > 0 ? normalized.map(() => theme.cardBorderColor) : [theme.emptyRingBorder],
  }
}

export function FinanceCharts({ charts }: { charts: FinanceChartBundle }) {
  const theme = useChartTheme()

  const ieLabels = charts.monthlyIncomeExpense.map((p) => p.label)
  const incomeVals = charts.monthlyIncomeExpense.map((p) => toSafeNumber(p.income))
  const expenseVals = charts.monthlyIncomeExpense.map((p) => toSafeNumber(p.expense))
  const maxIE = Math.max(0, ...incomeVals, ...expenseVals)

  const cfLabels = charts.cashFlow.map((p) => p.label)
  const cfVals = charts.cashFlow.map((p) => toSafeNumber(p.amount))
  const maxAbsCf = cfVals.reduce((m, v) => Math.max(m, Math.abs(v)), 0)

  const incomeArc = buildArcDataset(charts.incomeByCategory, theme)
  const expenseArc = buildArcDataset(charts.expenseByCategory, theme)
  const methodArc = buildArcDataset(charts.paymentMethods, theme)

  const profitRows =
    charts.projectProfit.length > 0
      ? charts.projectProfit
      : [{ label: "No Projects", profit: 0 }]
  const profitVals = profitRows.map((p) => toSafeNumber(p.profit))
  const maxProfit = profitVals.reduce((m, v) => Math.max(m, Math.abs(v)), 0)

  const currencyLegend = {
    display: true,
    position: "bottom" as const,
    labels: {
      color: theme.tickColor,
      boxWidth: 11,
      boxHeight: 11,
      useBorderRadius: true,
      borderRadius: 3,
      font: { size: 11 },
    },
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard title="Monthly Income vs Expense" subtitle="Bar Chart · Last 12 months">
        <div className="h-[260px] w-full">
          <Bar
            data={{
              labels: ieLabels,
              datasets: [
                {
                  label: "Income",
                  data: incomeVals,
                  backgroundColor: "rgba(16, 185, 129, 0.72)",
                  borderColor: "rgb(16, 185, 129)",
                  borderWidth: 2,
                  borderRadius: 5,
                  maxBarThickness: 22,
                },
                {
                  label: "Expense",
                  data: expenseVals,
                  backgroundColor: "rgba(255, 99, 132, 0.72)",
                  borderColor: "rgb(255, 99, 132)",
                  borderWidth: 2,
                  borderRadius: 5,
                  maxBarThickness: 22,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              interaction: { mode: "index", intersect: false },
              plugins: {
                legend: { ...currencyLegend, position: "top", align: "end" },
                tooltip: {
                  backgroundColor: theme.tooltipBg,
                  titleColor: theme.tooltipTitle,
                  bodyColor: theme.tooltipBody,
                  borderColor: theme.tooltipBorder,
                  borderWidth: 1,
                  padding: 10,
                  cornerRadius: 8,
                  callbacks: {
                    label: (ctx) =>
                      ` ${ctx.dataset.label}: ${formatCurrency(Number(ctx.raw ?? 0))}`,
                  },
                },
              },
              scales: {
                x: {
                  grid: { display: false },
                  border: { display: false },
                  ticks: { color: theme.tickColor, font: { size: 10 } },
                },
                y: {
                  beginAtZero: true,
                  suggestedMax: maxIE === 0 ? 50_000 : undefined,
                  grid: { color: theme.gridColor },
                  border: { display: false },
                  ticks: {
                    color: theme.tickColor,
                    font: { size: 10 },
                    callback: (v) => formatCompactInr(v),
                  },
                },
              },
            }}
          />
        </div>
      </ChartCard>

      <ChartCard title="Cash Flow" subtitle="Line Chart · Net monthly flow">
        <div className="h-[260px] w-full">
          <Line
            data={{
              labels: cfLabels,
              datasets: [
                {
                  label: "Net Flow",
                  data: cfVals,
                  borderColor: "rgb(54, 162, 235)",
                  borderWidth: 2.5,
                  tension: 0.35,
                  fill: true,
                  backgroundColor: (context: ScriptableContext<"line">) => {
                    const { ctx, chartArea } = context.chart
                    if (!chartArea) return "rgba(54, 162, 235, 0.16)"
                    const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom)
                    gradient.addColorStop(0, "rgba(54, 162, 235, 0.25)")
                    gradient.addColorStop(1, "rgba(54, 162, 235, 0.01)")
                    return gradient
                  },
                  pointRadius: 3.5,
                  pointHoverRadius: 5.5,
                  pointBackgroundColor: theme.pointBg,
                  pointBorderColor: "rgb(54, 162, 235)",
                  pointBorderWidth: 2,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              interaction: { mode: "index", intersect: false },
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
                    label: (ctx) => ` Net Flow: ${formatCurrency(Number(ctx.raw ?? 0))}`,
                  },
                },
              },
              scales: {
                x: {
                  grid: { display: false },
                  border: { display: false },
                  ticks: { color: theme.tickColor, font: { size: 10 } },
                },
                y: {
                  beginAtZero: maxAbsCf === 0,
                  suggestedMax: maxAbsCf === 0 ? 50_000 : undefined,
                  grid: { color: theme.gridColor },
                  border: { display: false },
                  ticks: {
                    color: theme.tickColor,
                    font: { size: 10 },
                    callback: (v) => formatCompactInr(v),
                  },
                },
              },
            }}
          />
        </div>
      </ChartCard>

      <ChartCard title="Income by Category" subtitle="Doughnut Chart">
        <div className="h-[260px] w-full">
          <Doughnut
            data={{
              labels: incomeArc.labels,
              datasets: [
                {
                  data: incomeArc.values,
                  backgroundColor: incomeArc.fills,
                  borderColor: incomeArc.borders,
                  borderWidth: 2,
                  hoverOffset: incomeArc.total > 0 ? 8 : 0,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              cutout: "60%",
              plugins: {
                legend: currencyLegend,
                tooltip: {
                  enabled: incomeArc.total > 0,
                  backgroundColor: theme.tooltipBg,
                  titleColor: theme.tooltipTitle,
                  bodyColor: theme.tooltipBody,
                  borderColor: theme.tooltipBorder,
                  borderWidth: 1,
                  padding: 10,
                  cornerRadius: 8,
                  callbacks: {
                    label: (ctx) =>
                      ` ${ctx.label}: ${formatCurrency(Number(ctx.raw ?? 0))}`,
                  },
                },
              },
            }}
          />
        </div>
      </ChartCard>

      <ChartCard title="Expense by Category" subtitle="Doughnut Chart">
        <div className="h-[260px] w-full">
          <Doughnut
            data={{
              labels: expenseArc.labels,
              datasets: [
                {
                  data: expenseArc.values,
                  backgroundColor: expenseArc.fills,
                  borderColor: expenseArc.borders,
                  borderWidth: 2,
                  hoverOffset: expenseArc.total > 0 ? 8 : 0,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              cutout: "60%",
              plugins: {
                legend: currencyLegend,
                tooltip: {
                  enabled: expenseArc.total > 0,
                  backgroundColor: theme.tooltipBg,
                  titleColor: theme.tooltipTitle,
                  bodyColor: theme.tooltipBody,
                  borderColor: theme.tooltipBorder,
                  borderWidth: 1,
                  padding: 10,
                  cornerRadius: 8,
                  callbacks: {
                    label: (ctx) =>
                      ` ${ctx.label}: ${formatCurrency(Number(ctx.raw ?? 0))}`,
                  },
                },
              },
            }}
          />
        </div>
      </ChartCard>

      <ChartCard title="Project Profit" subtitle="Horizontal Bar Chart · Top projects by net profit">
        <div className="h-[260px] w-full">
          <Bar
            data={{
              labels: profitRows.map((p) => p.label),
              datasets: [
                {
                  label: "Net Profit",
                  data: profitVals,
                  backgroundColor: profitVals.map((v) =>
                    v >= 0 ? "rgba(54, 162, 235, 0.75)" : "rgba(255, 99, 132, 0.75)",
                  ),
                  borderColor: profitVals.map((v) =>
                    v >= 0 ? "rgb(54, 162, 235)" : "rgb(255, 99, 132)",
                  ),
                  borderWidth: 2,
                  borderRadius: 5,
                  maxBarThickness: 24,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              indexAxis: "y",
              plugins: {
                legend: { display: false },
                tooltip: {
                  enabled: charts.projectProfit.length > 0,
                  backgroundColor: theme.tooltipBg,
                  titleColor: theme.tooltipTitle,
                  bodyColor: theme.tooltipBody,
                  borderColor: theme.tooltipBorder,
                  borderWidth: 1,
                  padding: 10,
                  cornerRadius: 8,
                  callbacks: {
                    label: (ctx) => ` Net Profit: ${formatCurrency(Number(ctx.raw ?? 0))}`,
                  },
                },
              },
              scales: {
                x: {
                  beginAtZero: true,
                  suggestedMax: maxProfit === 0 ? 50_000 : undefined,
                  grid: { color: theme.gridColor },
                  border: { display: false },
                  ticks: {
                    color: theme.tickColor,
                    font: { size: 10 },
                    callback: (v) => formatCompactInr(v),
                  },
                },
                y: {
                  grid: { display: false },
                  border: { display: false },
                  ticks: { color: theme.tickColor, font: { size: 10 } },
                },
              },
            }}
          />
        </div>
      </ChartCard>

      <ChartCard title="Payment Methods" subtitle="Pie Chart">
        <div className="h-[260px] w-full">
          <Pie
            data={{
              labels: methodArc.labels,
              datasets: [
                {
                  data: methodArc.values,
                  backgroundColor: methodArc.fills,
                  borderColor: methodArc.borders,
                  borderWidth: 2,
                  hoverOffset: methodArc.total > 0 ? 8 : 0,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              plugins: {
                legend: currencyLegend,
                tooltip: {
                  enabled: methodArc.total > 0,
                  backgroundColor: theme.tooltipBg,
                  titleColor: theme.tooltipTitle,
                  bodyColor: theme.tooltipBody,
                  borderColor: theme.tooltipBorder,
                  borderWidth: 1,
                  padding: 10,
                  cornerRadius: 8,
                  callbacks: {
                    label: (ctx) =>
                      ` ${ctx.label}: ${formatCurrency(Number(ctx.raw ?? 0))}`,
                  },
                },
              },
            }}
          />
        </div>
      </ChartCard>
    </div>
  )
}
