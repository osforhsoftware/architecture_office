"use client"

import { useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { FormSelect } from "@/components/form-select"
import { FormMultiSelect } from "@/components/form-multi-select"
import { assignProject, reassignReturnedProject } from "@/lib/actions"
import { formatRolesLabel, userHasRole } from "@/lib/constants"
import type { AppUser, Project } from "@/lib/types"

type StaffOption = {
  value: string
  label: string
  description?: string
  avatarUrl?: string | null
}

const ALL_DEPARTMENTS = "__all__"

function toStaffOptions(users: AppUser[]): StaffOption[] {
  return users.map((s) => ({
    value: String(s.id),
    label: s.name,
    description: formatRolesLabel(s),
    avatarUrl: s.avatar_url,
  }))
}

export function AssignmentPanel({
  project,
  multiAssign,
  staff,
  departmentOptions,
  sectionRoleMap,
  defaultDepartment,
  pending,
  onRun,
}: {
  project: Project
  multiAssign: boolean
  staff: AppUser[]
  departmentOptions: string[]
  sectionRoleMap: Record<string, string>
  /** Current workflow step / project section — used as the starting department filter */
  defaultDepartment?: string | null
  pending: boolean
  onRun: (action: (fd: FormData) => Promise<{ error?: string; success?: boolean }>, fd: FormData) => void
}) {
  const isReviewActive = project.status === "Pending Review"
  const departments = departmentOptions.length
    ? departmentOptions
    : Object.keys(sectionRoleMap)

  const preferredDepartment =
    (defaultDepartment && departments.includes(defaultDepartment)
      ? defaultDepartment
      : departments[0]) || ALL_DEPARTMENTS

  const preferredHasStaff = (() => {
    if (preferredDepartment === ALL_DEPARTMENTS) return staff.length > 0
    const role = sectionRoleMap[preferredDepartment]
    if (!role) return staff.length > 0
    return staff.some((s) => userHasRole(s, role))
  })()

  const [department, setDepartment] = useState(
    preferredHasStaff ? preferredDepartment : ALL_DEPARTMENTS,
  )

  const departmentSelectOptions = useMemo(
    () => [
      { value: ALL_DEPARTMENTS, label: "All departments" },
      ...departments.map((name) => ({ value: name, label: name })),
    ],
    [departments],
  )

  const filteredStaff = useMemo(() => {
    if (department === ALL_DEPARTMENTS) return staff
    const role = sectionRoleMap[department]
    if (!role) return staff
    return staff.filter((s) => userHasRole(s, role))
  }, [department, sectionRoleMap, staff])

  const staffOptions = useMemo(() => toStaffOptions(filteredStaff), [filteredStaff])

  const emptyHint =
    department === ALL_DEPARTMENTS
      ? "No active staff found."
      : `No staff in ${department}. Pick another department or All departments.`

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label>Department</Label>
        <FormSelect
          searchable
          value={department}
          onValueChange={(value) => setDepartment(value || ALL_DEPARTMENTS)}
          placeholder="Select department"
          options={departmentSelectOptions}
          emptyMessage="No departments available."
        />
        <p className="text-xs text-muted-foreground">
          Staff are listed by department. Switch department to assign from another team.
        </p>
      </div>

      {project.status === "Returned" ? (
        <form action={(fd) => onRun(reassignReturnedProject, fd)} className="flex flex-col gap-2">
          <input type="hidden" name="project_id" value={project.id} />
          <Label>Reassign returned project</Label>
          <FormMultiSelect
            name="assigned_to"
            required
            placeholder={staffOptions.length ? "Search or select staff..." : emptyHint}
            searchPlaceholder="Search staff..."
            options={staffOptions}
          />
          <Button type="submit" disabled={pending || staffOptions.length === 0}>
            Reassign
          </Button>
        </form>
      ) : null}

      {!isReviewActive ? (
        <form action={(fd) => onRun(assignProject, fd)} className="flex flex-col gap-2">
          <input type="hidden" name="project_id" value={project.id} />
          <Label>{multiAssign ? "Assign team" : "Assign staff"}</Label>
          {multiAssign ? (
            <FormMultiSelect
              key={`assign-multi-${department}`}
              name="assigned_to"
              required
              placeholder={staffOptions.length ? "Search or select staff..." : emptyHint}
              searchPlaceholder="Search staff..."
              options={staffOptions}
              defaultSelected={(project.site_assignee_ids ?? []).map(String)}
            />
          ) : (
            <FormSelect
              key={`assign-single-${department}`}
              name="assigned_to"
              required
              searchable
              placeholder={staffOptions.length ? "Select staff" : emptyHint}
              options={staffOptions}
              emptyMessage={emptyHint}
            />
          )}
          <Button type="submit" variant="outline" disabled={pending || staffOptions.length === 0}>
            {multiAssign ? "Assign team" : "Assign"}
          </Button>
        </form>
      ) : null}
    </div>
  )
}
