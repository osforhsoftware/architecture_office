import Link from "next/link"
import { redirect } from "next/navigation"
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  IndianRupee,
  Layers,
  Receipt,
  Users,
  Wallet,
} from "lucide-react"
import { getCurrentUser } from "@/lib/auth"
import { canAccessReports, formatCurrency } from "@/lib/constants"
import {
  getBillingOverview,
  getDashboardStats,
  getDepartmentStats,
  getKpiSparklines,
  getMonthlyProjectsTrend,
  getMonthlyRevenueTrend,
  getProjectsByType,
  getStaffPerformance,
} from "@/lib/queries"
import { toSafeNumber } from "@/lib/utils"
import { KpiCard } from "@/components/dashboard/kpi-card"
import {
  BillingBreakdownChart,
  DepartmentAnalytics,
  DepartmentComparisonChart,
  MonthlyProjectsVolumeChart,
  ProjectTypesChart,
  RevenueTrendChart,
  StatusDonutChart,
} from "@/components/dashboard/analytics-charts"

export default async function AdminReportsPage() {
  const user = await getCurrentUser()
  if (!user || !canAccessReports(user.role)) redirect("/admin")

  const [
    stats,
    sparklines,
    revenueTrend,
    projectsTrend,
    billingOverview,
    departmentStats,
    projectsByType,
    staffPerformance,
  ] = await Promise.all([
    getDashboardStats(),
    getKpiSparklines(),
    getMonthlyRevenueTrend(12),
    getMonthlyProjectsTrend(12),
    getBillingOverview(),
    getDepartmentStats(),
    getProjectsByType(),
    getStaffPerformance(),
  ])

  const currentMonth = toSafeNumber(
    revenueTrend[revenueTrend.length - 1]?.revenue,
    stats.monthlyRevenue,
  )
  const previousMonth = toSafeNumber(revenueTrend[revenueTrend.length - 2]?.revenue)

  const totalProjects = toSafeNumber(stats.total)
  const completedProjects = toSafeNumber(stats.completed)
  const completionRate =
    totalProjects > 0 ? Math.round((completedProjects / totalProjects) * 100) : 0

  const attentionCount =
    toSafeNumber(stats.pendingReview) +
    toSafeNumber(stats.correctionRequired) +
    toSafeNumber(stats.awaitingAssignment) +
    toSafeNumber(stats.returned)

  const collectionRate =
    billingOverview.totalAmount > 0
      ? Math.min(
          100,
          Math.round((billingOverview.advanceReceived / billingOverview.totalAmount) * 100),
        )
      : 0

  const activeDepartments = departmentStats.filter((d) => d.active_flag)

  return (
    <div className="flex flex-col gap-7">
      {/* Executive Header Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-border/80 bg-gradient-to-br from-card via-card to-primary/[0.04] p-5 shadow-premium sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-72 opacity-[0.04] dark:opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)",
            backgroundSize: "16px 16px",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full bg-primary/10 blur-3xl"
        />

        <div className="relative flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/[0.07] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-primary">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
              </span>
              Analytics &amp; Insights
            </div>
            <h2 className="mt-2.5 text-2xl font-bold tracking-tight text-foreground sm:text-[1.65rem]">
              Reports &amp; Office Analytics
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Department distribution, project status health, 12-month revenue trends, billing
              settlement, and team workload.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/admin/projects"
              className="inline-flex items-center gap-1.5 rounded-xl border border-border/70 bg-background/80 px-3 py-2 text-xs font-medium text-foreground shadow-xs backdrop-blur-xs transition-colors hover:border-primary/40 hover:text-primary"
            >
              <Layers className="size-3.5 text-primary" />
              Projects Pipeline
              <ArrowUpRight className="size-3.5 text-muted-foreground" />
            </Link>
            <Link
              href="/admin/billing"
              className="inline-flex items-center gap-1.5 rounded-xl border border-border/70 bg-background/80 px-3 py-2 text-xs font-medium text-foreground shadow-xs backdrop-blur-xs transition-colors hover:border-primary/40 hover:text-primary"
            >
              <Receipt className="size-3.5 text-primary" />
              Project Billing
              <ArrowUpRight className="size-3.5 text-muted-foreground" />
            </Link>
            <Link
              href="/admin/finance/reports"
              className="inline-flex items-center gap-1.5 rounded-xl border border-primary/25 bg-primary/[0.08] px-3 py-2 text-xs font-semibold text-primary shadow-xs transition-colors hover:bg-primary/[0.14]"
            >
              <IndianRupee className="size-3.5" />
              Finance Ledgers
              <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Top KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total Clients"
          value={toSafeNumber(stats.totalClients)}
          icon="users"
          sparkline={sparklines.clients}
          href="/admin/clients"
          delay={0}
        />
        <KpiCard
          label="Total Projects"
          value={totalProjects}
          icon="folder-kanban"
          sparkline={sparklines.projects}
          href="/admin/projects"
          delay={0.04}
        />
        <KpiCard
          label="Completed Projects"
          value={completedProjects}
          icon="check-circle"
          trend={completionRate}
          trendLabel="completion rate"
          href="/admin/projects?status=Completed"
          delay={0.08}
        />
        <KpiCard
          label="Needs Attention"
          value={attentionCount}
          icon="clock"
          href="/admin/projects?filter=attention"
          delay={0.12}
        />
      </section>

      {/* Financial & Operational Highlight Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-start justify-between gap-3 rounded-xl border border-border/60 bg-card p-4 shadow-premium">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Revenue Collected</p>
            <p className="mt-1.5 text-xl font-bold tracking-tight tabular-nums text-foreground">
              {formatCurrency(stats.totalRevenue)}
            </p>
            <p className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">
              {collectionRate}% of total billed value
            </p>
          </div>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <IndianRupee className="size-4" />
          </span>
        </div>

        <div className="flex items-start justify-between gap-3 rounded-xl border border-border/60 bg-card p-4 shadow-premium">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Outstanding Balance</p>
            <p className="mt-1.5 text-xl font-bold tracking-tight tabular-nums text-foreground">
              {formatCurrency(stats.outstanding)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {toSafeNumber(stats.paymentsPending)} projects awaiting settlement
            </p>
          </div>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <Wallet className="size-4" />
          </span>
        </div>

        <div className="flex items-start justify-between gap-3 rounded-xl border border-border/60 bg-card p-4 shadow-premium">
          <div>
            <p className="text-xs font-medium text-muted-foreground">This Month Collection</p>
            <p className="mt-1.5 text-xl font-bold tracking-tight tabular-nums text-foreground">
              {formatCurrency(currentMonth)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Last month: {formatCurrency(previousMonth)}
            </p>
          </div>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <CheckCircle2 className="size-4" />
          </span>
        </div>

        <div className="flex items-start justify-between gap-3 rounded-xl border border-border/60 bg-card p-4 shadow-premium">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Field &amp; Site Operations</p>
            <p className="mt-1.5 text-xl font-bold tracking-tight tabular-nums text-foreground">
              {toSafeNumber(stats.siteVisitPending) +
                toSafeNumber(stats.underConstruction) +
                toSafeNumber(stats.plinthInspection)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {toSafeNumber(stats.underConstruction)} construction ·{" "}
              {toSafeNumber(stats.siteVisitPending)} site visits
            </p>
          </div>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400">
            <AlertTriangle className="size-4" />
          </span>
        </div>
      </section>

      {/* Row 1: Department Bar Chart + Department Distribution Pie/Doughnut Chart */}
      <DepartmentAnalytics data={stats.bySection} />

      {/* Row 2: Status Breakdown Doughnut/Pie/Bar Chart + 12-Month Revenue Line/Bar Chart */}
      <div className="grid gap-4 lg:grid-cols-2">
        <StatusDonutChart data={stats.byStatus} />
        <RevenueTrendChart
          data={revenueTrend}
          currentMonth={currentMonth}
          previousMonth={previousMonth}
        />
      </div>

      {/* Row 3: 12-Month Project Intake vs Completions (Bar/Line) + Billing Settlement (Doughnut/Pie) */}
      <div className="grid gap-4 lg:grid-cols-2">
        <MonthlyProjectsVolumeChart data={projectsTrend} />
        <BillingBreakdownChart
          totalAmount={billingOverview.totalAmount}
          advanceReceived={billingOverview.advanceReceived}
          balanceDue={billingOverview.balanceDue}
          paidProjects={billingOverview.paidProjects}
          partialProjects={billingOverview.partialProjects}
          unpaidProjects={billingOverview.unpaidProjects}
        />
      </div>

      {/* Row 4: Department Capacity Grouped Bar Chart + Project Categories Pie/Doughnut Chart */}
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <DepartmentComparisonChart departments={activeDepartments} />
        </div>
        <div className="lg:col-span-2">
          <ProjectTypesChart data={projectsByType} />
        </div>
      </div>

      {/* Row 5: Structured Summary Tables (Departments & Staff Performance) */}
      <section className="grid gap-4 lg:grid-cols-2">
        {/* Department Summary Table */}
        <div className="rounded-xl border border-border/60 bg-card p-5 shadow-premium">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="size-4 text-primary" />
              <div>
                <h3 className="text-sm font-semibold">Department Summary</h3>
                <p className="text-xs text-muted-foreground">
                  Staffing, active queue, and completed deliveries
                </p>
              </div>
            </div>
            <Link
              href="/admin/departments"
              className="text-xs font-medium text-primary hover:underline"
            >
              Manage
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border/60 text-muted-foreground">
                  <th className="pb-2.5 font-medium">Department</th>
                  <th className="pb-2.5 text-right font-medium">Staff</th>
                  <th className="pb-2.5 text-right font-medium">Active</th>
                  <th className="pb-2.5 text-right font-medium">Completed</th>
                  <th className="pb-2.5 text-right font-medium">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {activeDepartments.map((dept) => {
                  const deptTotal = toSafeNumber(dept.active) + toSafeNumber(dept.completed)
                  const rate =
                    deptTotal > 0
                      ? Math.round((toSafeNumber(dept.completed) / deptTotal) * 100)
                      : 0
                  return (
                    <tr key={dept.id} className="transition-colors hover:bg-muted/30">
                      <td className="py-2.5 pr-3 font-medium text-foreground">{dept.section}</td>
                      <td className="py-2.5 text-right tabular-nums text-muted-foreground">
                        {toSafeNumber(dept.staff)}
                      </td>
                      <td className="py-2.5 text-right font-medium tabular-nums text-sky-600 dark:text-sky-400">
                        {toSafeNumber(dept.active)}
                      </td>
                      <td className="py-2.5 text-right font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
                        {toSafeNumber(dept.completed)}
                      </td>
                      <td className="py-2.5 text-right font-semibold tabular-nums">
                        {rate}%
                      </td>
                    </tr>
                  )
                })}
                {activeDepartments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-muted-foreground">
                      No active departments configured.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>

        {/* Staff Productivity Table */}
        <div className="rounded-xl border border-border/60 bg-card p-5 shadow-premium">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="size-4 text-primary" />
              <div>
                <h3 className="text-sm font-semibold">Staff Workload &amp; Output</h3>
                <p className="text-xs text-muted-foreground">
                  Assigned active projects and completed milestones per team member
                </p>
              </div>
            </div>
            <Link
              href="/admin/staff"
              className="text-xs font-medium text-primary hover:underline"
            >
              View staff
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border/60 text-muted-foreground">
                  <th className="pb-2.5 font-medium">Team Member</th>
                  <th className="pb-2.5 font-medium">Role</th>
                  <th className="pb-2.5 text-right font-medium">Active</th>
                  <th className="pb-2.5 text-right font-medium">Done</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {staffPerformance.slice(0, 8).map((member) => (
                  <tr key={`${member.name}-${member.role}`} className="transition-colors hover:bg-muted/30">
                    <td className="py-2.5 pr-3 font-medium text-foreground">{member.name}</td>
                    <td className="py-2.5 pr-3 text-muted-foreground">
                      {member.role === "Acmmo Admin" ? "Super Admin" : member.role}
                    </td>
                    <td className="py-2.5 text-right font-medium tabular-nums text-sky-600 dark:text-sky-400">
                      {toSafeNumber(member.assigned)}
                    </td>
                    <td className="py-2.5 text-right font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
                      {toSafeNumber(member.completed)}
                    </td>
                  </tr>
                ))}
                {staffPerformance.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-muted-foreground">
                      No staff members added yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  )
}
