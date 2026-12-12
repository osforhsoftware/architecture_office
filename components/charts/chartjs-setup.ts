"use client"

import { useEffect, useState } from "react"
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Title,
  Tooltip,
} from "chart.js"

let registered = false

export function ensureChartJsRegistered() {
  if (registered) return
  ChartJS.register(
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    BarElement,
    ArcElement,
    Title,
    Tooltip,
    Legend,
    Filler,
  )
  registered = true
}

ensureChartJsRegistered()

/** Official Chart.js palette — crisp translucent fills paired with 2px solid borders. */
export const CHARTJS_PALETTE = [
  { fill: "rgba(54, 162, 235, 0.72)", border: "rgb(54, 162, 235)", solid: "#36A2EB" },   // Blue
  { fill: "rgba(75, 192, 192, 0.72)", border: "rgb(75, 192, 192)", solid: "#4BC0C0" },   // Teal
  { fill: "rgba(255, 99, 132, 0.72)", border: "rgb(255, 99, 132)", solid: "#FF6384" },   // Rose
  { fill: "rgba(255, 159, 64, 0.75)", border: "rgb(255, 159, 64)", solid: "#FF9F40" },   // Orange
  { fill: "rgba(153, 102, 255, 0.72)", border: "rgb(153, 102, 255)", solid: "#9966FF" }, // Purple
  { fill: "rgba(16, 185, 129, 0.72)", border: "rgb(16, 185, 129)", solid: "#10B981" },   // Emerald
  { fill: "rgba(255, 205, 86, 0.78)", border: "rgb(245, 185, 45)", solid: "#FFCD56" },   // Yellow
  { fill: "rgba(99, 102, 241, 0.72)", border: "rgb(99, 102, 241)", solid: "#6366F1" },   // Indigo
] as const

export const STATUS_CHART_COLORS: Record<string, { fill: string; border: string; solid: string }> = {
  New: { fill: "rgba(100, 116, 139, 0.72)", border: "rgb(100, 116, 139)", solid: "#64748B" },
  "Awaiting Assignment": { fill: "rgba(56, 189, 248, 0.75)", border: "rgb(14, 165, 233)", solid: "#0EA5E9" },
  Assigned: { fill: "rgba(54, 162, 235, 0.75)", border: "rgb(54, 162, 235)", solid: "#36A2EB" },
  "In Progress": { fill: "rgba(16, 185, 129, 0.75)", border: "rgb(16, 185, 129)", solid: "#10B981" },
  "Work Completed": { fill: "rgba(75, 192, 192, 0.75)", border: "rgb(75, 192, 192)", solid: "#4BC0C0" },
  Pending: { fill: "rgba(255, 159, 64, 0.78)", border: "rgb(255, 159, 64)", solid: "#FF9F40" },
  "Pending Review": { fill: "rgba(153, 102, 255, 0.75)", border: "rgb(153, 102, 255)", solid: "#9966FF" },
  Approved: { fill: "rgba(34, 197, 94, 0.75)", border: "rgb(34, 197, 94)", solid: "#22C55E" },
  "Correction Required": { fill: "rgba(255, 99, 132, 0.78)", border: "rgb(255, 99, 132)", solid: "#FF6384" },
  Returned: { fill: "rgba(239, 68, 68, 0.75)", border: "rgb(239, 68, 68)", solid: "#EF4444" },
  "Waiting for Client": { fill: "rgba(255, 205, 86, 0.8)", border: "rgb(245, 185, 45)", solid: "#F5B92D" },
  "Waiting for Documents": { fill: "rgba(245, 158, 11, 0.75)", border: "rgb(245, 158, 11)", solid: "#F59E0B" },
  "Waiting for Government Approval": { fill: "rgba(99, 102, 241, 0.75)", border: "rgb(99, 102, 241)", solid: "#6366F1" },
  "Waiting for Payment": { fill: "rgba(6, 182, 212, 0.75)", border: "rgb(6, 182, 212)", solid: "#06B6D4" },
  "On Hold": { fill: "rgba(148, 163, 184, 0.75)", border: "rgb(148, 163, 184)", solid: "#94A3B8" },
  Completed: { fill: "rgba(5, 150, 105, 0.78)", border: "rgb(5, 150, 105)", solid: "#059669" },
  Closed: { fill: "rgba(71, 85, 105, 0.75)", border: "rgb(71, 85, 105)", solid: "#475569" },
  Cancelled: { fill: "rgba(225, 29, 72, 0.65)", border: "rgb(225, 29, 72)", solid: "#E11D48" },
}

export function getPaletteColor(index: number) {
  return CHARTJS_PALETTE[index % CHARTJS_PALETTE.length]
}

export function getStatusChartColor(status: string, index = 0) {
  return STATUS_CHART_COLORS[status] ?? getPaletteColor(index)
}

export function useChartTheme() {
  const [isDark, setIsDark] = useState(false)

  useEffect(() => {
    const root = document.documentElement
    const update = () => setIsDark(root.classList.contains("dark"))
    update()

    const observer = new MutationObserver(update)
    observer.observe(root, { attributes: true, attributeFilter: ["class"] })
    return () => observer.disconnect()
  }, [])

  return {
    isDark,
    tickColor: isDark ? "rgba(226, 232, 240, 0.72)" : "rgba(71, 85, 105, 0.85)",
    gridColor: isDark ? "rgba(148, 163, 184, 0.12)" : "rgba(148, 163, 184, 0.18)",
    cardBorderColor: isDark ? "#262626" : "#ffffff",
    emptyRingFill: isDark ? "rgba(148, 163, 184, 0.16)" : "rgba(203, 213, 225, 0.55)",
    emptyRingBorder: isDark ? "rgba(148, 163, 184, 0.25)" : "rgba(148, 163, 184, 0.4)",
    pointBg: isDark ? "#1e293b" : "#ffffff",
    tooltipBg: isDark ? "rgba(15, 23, 42, 0.96)" : "rgba(15, 23, 42, 0.92)",
    tooltipTitle: "#f8fafc",
    tooltipBody: "#e2e8f0",
    tooltipBorder: isDark ? "rgba(148, 163, 184, 0.25)" : "rgba(148, 163, 184, 0.2)",
  }
}

export function formatCompactInr(value: number | string): string {
  const num = Number(value) || 0
  const abs = Math.abs(num)
  const sign = num < 0 ? "-" : ""
  if (abs === 0) return "₹0"
  if (abs >= 10_000_000) return `${sign}₹${(abs / 10_000_000).toFixed(abs >= 100_000_000 ? 0 : 1)}Cr`
  if (abs >= 100_000) return `${sign}₹${(abs / 100_000).toFixed(abs >= 1_000_000 ? 0 : 1)}L`
  if (abs >= 1_000) return `${sign}₹${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`
  return `${sign}₹${Math.round(abs)}`
}
