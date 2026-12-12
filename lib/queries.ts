import "server-only"
import { sql } from "./db"
import { toSafeNumber } from "./utils"
import {
  buildSearchPattern,
  clampPage,
  pageOffset,
  parsePage,
  parsePageSize,
  toPaginatedResult,
  type PaginatedResult,
  type PaginationParams,
} from "./pagination"
import type {
  AppUser,
  AuditLog,
  ChecklistItem,
  Client,
  Invoice,
  InvoiceLineItem,
  InvoicePayment,
  InvoiceWithDetails,
  Notification,
  OfficeProfile,
  Payment,
  Project,
  ProjectAssignee,
  ProjectFile,
  ProjectKmapArea,
  ReturnHistory,
  StatusHistory,
} from "./types"
import { DEFAULT_INVOICE_TERMS, roleToKey } from "./constants"
import { parseUpiPaymentApp } from "./upi-apps"
import { getRoleSectionMap, listDepartments } from "./departments"
import { listProjectServices, listProjectServiceDefs } from "./project-services"
import { listDocumentTemplates } from "./document-templates"
import { deriveInvoiceStatus, normalizeDateField } from "./invoice-utils"
import { attachUserRoles, attachUserRolesMany } from "./staff-roles"
import { ensureClientExtraColumns } from "./client-schema"
import { parseClientSource } from "./client-source"
import { ensureProjectAcmmoUpdates } from "./project-schema"

export type { PaginatedResult } from "./pagination"

function parseJsonStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string" && item.trim() !== "")
  }
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value) as unknown
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === "string" && item.trim() !== "")
        : []
    } catch {
      return []
    }
  }
  return []
}

function normalizeClient(client: Client): Client {
  return {
    ...client,
    street: client.street ?? null,
    district: client.district ?? null,
    aadhaar_numbers: parseJsonStringList(client.aadhaar_numbers),
    linked_numbers: parseJsonStringList(client.linked_numbers),
    source: parseClientSource(client.source),
    finance_linked: Boolean(client.finance_linked),
    project_count: toSafeNumber(client.project_count),
  }
}

function normalizeClients(clients: Client[]): Client[] {
  return clients.map(normalizeClient)
}

export interface ProjectListFilters extends PaginationParams {
  status?: string
  section?: string
  priority?: string
  /** Dashboard filter — attention, delayed, site_visit_pending, etc. */
  filter?: string
  /** Billing filter — pending | Unpaid | Partially Paid | Paid */
  paymentStatus?: string
}

export interface DepartmentRow {
  id: number
  section: string
  role_label: string
  role_key: string
  sort_order: number
  active_flag: boolean
  active: number
  completed: number
  staff: number
}

// ---------------------------------------------------------------------------
// Staff / Users
// ---------------------------------------------------------------------------

export async function getStaffUsers(role?: string): Promise<AppUser[]> {
  if (role) {
    const roleKey = roleToKey(role)
    const rows = (await sql`
      SELECT DISTINCT u.id, u.username, u.role, u.name, u.email, u.phone, u.avatar_url, u.active, u.created_at
      FROM app_users u
      LEFT JOIN staff_roles sr ON sr.user_id = u.id
      WHERE u.active = true
        AND u.role NOT IN ('Acmmo Admin', 'Super Admin', 'Admin')
        AND (
          u.role = ${role}
          OR (${roleKey} IS NOT NULL AND sr.role_key = ${roleKey})
        )
      ORDER BY u.name
    `) as AppUser[]
    return attachUserRolesMany(rows)
  }
  const rows = (await sql`
    SELECT id, username, role, name, email, phone, avatar_url, active, created_at
    FROM app_users
    WHERE role NOT IN ('Acmmo Admin', 'Super Admin', 'Admin') AND active = true
    ORDER BY name
  `) as AppUser[]
  return attachUserRolesMany(rows)
}

export async function getStaffPaginated(
  params: PaginationParams = {},
): Promise<PaginatedResult<AppUser>> {
  const requestedPage = parsePage(params.page)
  const pageSize = parsePageSize(params.pageSize)
  const search = buildSearchPattern(params.search)

  const countRows = (await sql`
    SELECT COUNT(*) AS count
    FROM app_users u
    WHERE u.role NOT IN ('Acmmo Admin', 'Super Admin', 'Admin')
      AND (${search} IS NULL OR
        u.name LIKE ${search} OR
        u.username LIKE ${search} OR
        u.email LIKE ${search} OR
        u.phone LIKE ${search} OR
        u.role LIKE ${search} OR
        EXISTS (
          SELECT 1 FROM staff_roles sr
          WHERE sr.user_id = u.id AND sr.role_key LIKE ${search}
        ))
  `) as { count: number }[]
  const total = toSafeNumber(countRows[0]?.count)
  const page = clampPage(requestedPage, total, pageSize)
  const offset = pageOffset(page, pageSize)

  const rows =
    pageSize === -1
      ? ((await sql`
          SELECT id, username, role, name, email, phone, avatar_url, active, created_at
          FROM app_users u
          WHERE u.role NOT IN ('Acmmo Admin', 'Super Admin', 'Admin')
            AND (${search} IS NULL OR
              u.name LIKE ${search} OR
              u.username LIKE ${search} OR
              u.email LIKE ${search} OR
              u.phone LIKE ${search} OR
              u.role LIKE ${search} OR
              EXISTS (
                SELECT 1 FROM staff_roles sr
                WHERE sr.user_id = u.id AND sr.role_key LIKE ${search}
              ))
          ORDER BY u.created_at DESC
        `) as AppUser[])
      : ((await sql`
          SELECT id, username, role, name, email, phone, avatar_url, active, created_at
          FROM app_users u
          WHERE u.role NOT IN ('Acmmo Admin', 'Super Admin', 'Admin')
            AND (${search} IS NULL OR
              u.name LIKE ${search} OR
              u.username LIKE ${search} OR
              u.email LIKE ${search} OR
              u.phone LIKE ${search} OR
              u.role LIKE ${search} OR
              EXISTS (
                SELECT 1 FROM staff_roles sr
                WHERE sr.user_id = u.id AND sr.role_key LIKE ${search}
              ))
          ORDER BY u.created_at DESC
          LIMIT ${pageSize} OFFSET ${offset}
        `) as AppUser[])

  return toPaginatedResult(await attachUserRolesMany(rows), total, page, pageSize)
}

export async function getAdminUsers(): Promise<AppUser[]> {
  return (await sql`
    SELECT id, username, role, name, email, phone, avatar_url, active, created_at
    FROM app_users
    WHERE role = 'Admin'
    ORDER BY name
  `) as AppUser[]
}

export async function getAllUsersPaginated(
  params: PaginationParams = {},
): Promise<PaginatedResult<AppUser>> {
  const requestedPage = parsePage(params.page)
  const pageSize = parsePageSize(params.pageSize)
  const search = buildSearchPattern(params.search)

  const countRows = (await sql`
    SELECT COUNT(*) AS count
    FROM app_users u
    WHERE (${search} IS NULL OR
      u.name LIKE ${search} OR
      u.username LIKE ${search} OR
      u.email LIKE ${search} OR
      u.phone LIKE ${search} OR
      u.role LIKE ${search})
  `) as { count: number }[]
  const total = toSafeNumber(countRows[0]?.count)
  const page = clampPage(requestedPage, total, pageSize)
  const offset = pageOffset(page, pageSize)

  const rows =
    pageSize === -1
      ? ((await sql`
          SELECT id, username, role, name, email, phone, avatar_url, active, created_at
          FROM app_users u
          WHERE (${search} IS NULL OR
            u.name LIKE ${search} OR
            u.username LIKE ${search} OR
            u.email LIKE ${search} OR
            u.phone LIKE ${search} OR
            u.role LIKE ${search})
          ORDER BY
            CASE u.role
              WHEN 'Acmmo Admin' THEN 0
              WHEN 'Super Admin' THEN 0
              WHEN 'Admin' THEN 1
              ELSE 2
            END,
            u.name ASC
        `) as AppUser[])
      : ((await sql`
          SELECT id, username, role, name, email, phone, avatar_url, active, created_at
          FROM app_users u
          WHERE (${search} IS NULL OR
            u.name LIKE ${search} OR
            u.username LIKE ${search} OR
            u.email LIKE ${search} OR
            u.phone LIKE ${search} OR
            u.role LIKE ${search})
          ORDER BY
            CASE u.role
              WHEN 'Acmmo Admin' THEN 0
              WHEN 'Super Admin' THEN 0
              WHEN 'Admin' THEN 1
              ELSE 2
            END,
            u.name ASC
          LIMIT ${pageSize} OFFSET ${offset}
        `) as AppUser[])

  return toPaginatedResult(rows, total, page, pageSize)
}

export async function getAuditLogsPaginated(
  params: PaginationParams = {},
): Promise<PaginatedResult<AuditLog>> {
  const requestedPage = parsePage(params.page)
  const pageSize = parsePageSize(params.pageSize)
  const search = buildSearchPattern(params.search)

  const countRows = (await sql`
    SELECT COUNT(*) AS count
    FROM audit_logs a
    LEFT JOIN app_users u ON u.id = a.user_id
    WHERE (${search} IS NULL OR
      a.action LIKE ${search} OR
      a.entity_type LIKE ${search} OR
      a.role LIKE ${search} OR
      u.name LIKE ${search})
  `) as { count: number }[]
  const total = toSafeNumber(countRows[0]?.count)
  const page = clampPage(requestedPage, total, pageSize)
  const offset = pageOffset(page, pageSize)

  const rows =
    pageSize === -1
      ? ((await sql`
          SELECT a.*, u.name AS user_name
          FROM audit_logs a
          LEFT JOIN app_users u ON u.id = a.user_id
          WHERE (${search} IS NULL OR
            a.action LIKE ${search} OR
            a.entity_type LIKE ${search} OR
            a.role LIKE ${search} OR
            u.name LIKE ${search})
          ORDER BY a.created_at DESC
        `) as AuditLog[])
      : ((await sql`
          SELECT a.*, u.name AS user_name
          FROM audit_logs a
          LEFT JOIN app_users u ON u.id = a.user_id
          WHERE (${search} IS NULL OR
            a.action LIKE ${search} OR
            a.entity_type LIKE ${search} OR
            a.role LIKE ${search} OR
            u.name LIKE ${search})
          ORDER BY a.created_at DESC
          LIMIT ${pageSize} OFFSET ${offset}
        `) as AuditLog[])

  return toPaginatedResult(rows, total, page, pageSize)
}

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

export async function getClients(search?: string): Promise<Client[]> {
  await ensureClientExtraColumns()
  if (search && search.trim()) {
    const q = `%${search.trim()}%`
    return normalizeClients(
      (await sql`
      SELECT c.*,
        (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id) AS project_count
      FROM clients c
      WHERE COALESCE(c.source, 'office') <> 'finance'
        AND (c.name LIKE ${q} OR c.phone LIKE ${q} OR c.email LIKE ${q})
      ORDER BY c.created_at DESC
    `) as Client[],
    )
  }
  return normalizeClients(
    (await sql`
    SELECT c.*,
      (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id) AS project_count
    FROM clients c
    WHERE COALESCE(c.source, 'office') <> 'finance'
    ORDER BY c.created_at DESC
  `) as Client[],
  )
}

/** Finance roster: created in Finance, or an office client explicitly linked in. */
export async function getFinanceClients(search?: string): Promise<Client[]> {
  await ensureClientExtraColumns()
  if (search && search.trim()) {
    const q = `%${search.trim()}%`
    return normalizeClients(
      (await sql`
      SELECT c.*,
        (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id) AS project_count
      FROM clients c
      WHERE (COALESCE(c.source, 'office') = 'finance' OR COALESCE(c.finance_linked, 0) = 1)
        AND (c.name LIKE ${q} OR c.phone LIKE ${q} OR c.email LIKE ${q})
      ORDER BY c.name ASC
    `) as Client[],
    )
  }
  return normalizeClients(
    (await sql`
    SELECT c.*,
      (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id) AS project_count
    FROM clients c
    WHERE COALESCE(c.source, 'office') = 'finance' OR COALESCE(c.finance_linked, 0) = 1
    ORDER BY c.name ASC
  `) as Client[],
  )
}

export async function getFinanceClientsPaginated(
  params: PaginationParams = {},
): Promise<PaginatedResult<Client>> {
  await ensureClientExtraColumns()
  const requestedPage = parsePage(params.page)
  const pageSize = parsePageSize(params.pageSize)
  const search = buildSearchPattern(params.search)

  const countRows = (await sql`
    SELECT COUNT(*) AS count
    FROM clients c
    WHERE (COALESCE(c.source, 'office') = 'finance' OR COALESCE(c.finance_linked, 0) = 1)
      AND (${search} IS NULL OR
        c.name LIKE ${search} OR
        c.phone LIKE ${search} OR
        c.email LIKE ${search} OR
        c.address LIKE ${search} OR
        c.district LIKE ${search} OR
        CAST(c.id AS CHAR) LIKE ${search})
  `) as { count: number }[]
  const total = toSafeNumber(countRows[0]?.count)
  const page = clampPage(requestedPage, total, pageSize)
  const offset = pageOffset(page, pageSize)

  const rows =
    pageSize === -1
      ? ((await sql`
          SELECT c.*,
            (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id) AS project_count
          FROM clients c
          WHERE (COALESCE(c.source, 'office') = 'finance' OR COALESCE(c.finance_linked, 0) = 1)
            AND (${search} IS NULL OR
              c.name LIKE ${search} OR
              c.phone LIKE ${search} OR
              c.email LIKE ${search} OR
              c.address LIKE ${search} OR
              c.district LIKE ${search} OR
              CAST(c.id AS CHAR) LIKE ${search})
          ORDER BY c.name ASC
        `) as Client[])
      : ((await sql`
          SELECT c.*,
            (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id) AS project_count
          FROM clients c
          WHERE (COALESCE(c.source, 'office') = 'finance' OR COALESCE(c.finance_linked, 0) = 1)
            AND (${search} IS NULL OR
              c.name LIKE ${search} OR
              c.phone LIKE ${search} OR
              c.email LIKE ${search} OR
              c.address LIKE ${search} OR
              c.district LIKE ${search} OR
              CAST(c.id AS CHAR) LIKE ${search})
          ORDER BY c.name ASC
          LIMIT ${pageSize} OFFSET ${offset}
        `) as Client[])

  return toPaginatedResult(normalizeClients(rows), total, page, pageSize)
}

/** Office clients that are not yet visible inside Finance. */
export async function getLinkableOfficeClients(): Promise<Client[]> {
  await ensureClientExtraColumns()
  return normalizeClients(
    (await sql`
    SELECT c.*,
      (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id) AS project_count
    FROM clients c
    WHERE COALESCE(c.source, 'office') <> 'finance'
      AND COALESCE(c.finance_linked, 0) = 0
    ORDER BY c.name ASC
  `) as Client[],
  )
}

export async function getClient(id: number): Promise<Client | null> {
  await ensureClientExtraColumns()
  const rows = (await sql`SELECT * FROM clients WHERE id = ${id} LIMIT 1`) as Client[]
  return rows[0] ? normalizeClient(rows[0]) : null
}

export async function getClientCount(): Promise<number> {
  await ensureClientExtraColumns()
  const rows = (await sql`
    SELECT COUNT(*) AS count FROM clients
    WHERE COALESCE(source, 'office') <> 'finance'
  `) as { count: number }[]
  return toSafeNumber(rows[0]?.count)
}

export interface ClientListFilters extends PaginationParams {
  district?: string
  hasProjects?: string
}

export async function getClientsPaginated(
  params: ClientListFilters = {},
): Promise<PaginatedResult<Client>> {
  await ensureClientExtraColumns()
  const requestedPage = parsePage(params.page)
  const pageSize = parsePageSize(params.pageSize)
  const search = buildSearchPattern(params.search)
  const district =
    params.district && params.district !== "all" ? params.district : null
  const hasProjects =
    params.hasProjects === "with" ? "with" : params.hasProjects === "without" ? "without" : null

  const countRows = (await sql`
    SELECT COUNT(*) AS count
    FROM clients c
    WHERE (${search} IS NULL OR
      c.name LIKE ${search} OR
      c.phone LIKE ${search} OR
      c.email LIKE ${search} OR
      c.address LIKE ${search} OR
      c.district LIKE ${search} OR
      CAST(c.id AS CHAR) LIKE ${search})
      AND (${district} IS NULL OR c.district = ${district})
      AND (
        ${hasProjects} IS NULL OR
        (${hasProjects} = 'with' AND EXISTS (SELECT 1 FROM projects p WHERE p.client_id = c.id)) OR
        (${hasProjects} = 'without' AND NOT EXISTS (SELECT 1 FROM projects p WHERE p.client_id = c.id))
      )
      AND COALESCE(c.source, 'office') <> 'finance'
  `) as { count: number }[]
  const total = toSafeNumber(countRows[0]?.count)
  const page = clampPage(requestedPage, total, pageSize)
  const offset = pageOffset(page, pageSize)

  const rows =
    pageSize === -1
      ? ((await sql`
          SELECT c.*,
            (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id) AS project_count
          FROM clients c
          WHERE (${search} IS NULL OR
            c.name LIKE ${search} OR
            c.phone LIKE ${search} OR
            c.email LIKE ${search} OR
            c.address LIKE ${search} OR
            c.district LIKE ${search} OR
            CAST(c.id AS CHAR) LIKE ${search})
            AND (${district} IS NULL OR c.district = ${district})
            AND (
              ${hasProjects} IS NULL OR
              (${hasProjects} = 'with' AND EXISTS (SELECT 1 FROM projects p WHERE p.client_id = c.id)) OR
              (${hasProjects} = 'without' AND NOT EXISTS (SELECT 1 FROM projects p WHERE p.client_id = c.id))
            )
            AND COALESCE(c.source, 'office') <> 'finance'
          ORDER BY c.created_at DESC
        `) as Client[])
      : ((await sql`
          SELECT c.*,
            (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id) AS project_count
          FROM clients c
          WHERE (${search} IS NULL OR
            c.name LIKE ${search} OR
            c.phone LIKE ${search} OR
            c.email LIKE ${search} OR
            c.address LIKE ${search} OR
            c.district LIKE ${search} OR
            CAST(c.id AS CHAR) LIKE ${search})
            AND (${district} IS NULL OR c.district = ${district})
            AND (
              ${hasProjects} IS NULL OR
              (${hasProjects} = 'with' AND EXISTS (SELECT 1 FROM projects p WHERE p.client_id = c.id)) OR
              (${hasProjects} = 'without' AND NOT EXISTS (SELECT 1 FROM projects p WHERE p.client_id = c.id))
            )
            AND COALESCE(c.source, 'office') <> 'finance'
          ORDER BY c.created_at DESC
          LIMIT ${pageSize} OFFSET ${offset}
        `) as Client[])

  return toPaginatedResult(normalizeClients(rows), total, page, pageSize)
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export async function getAllProjectsForExport(): Promise<Project[]> {
  return (await sql`
    SELECT p.*, c.name AS client_name, c.phone AS client_phone, u.name AS assignee_name
    FROM projects p
    JOIN clients c ON c.id = p.client_id
    LEFT JOIN app_users u ON u.id = p.assigned_to
    ORDER BY p.updated_at DESC
  `) as Project[]
}

export async function getProjectsForInvoiceSelect(): Promise<InvoiceProjectOption[]> {
  return (await sql`
    SELECT
      p.id,
      p.code,
      p.name,
      p.location,
      p.project_amount,
      p.client_id,
      c.name AS client_name,
      c.phone AS client_phone,
      c.email AS client_email,
      c.address AS client_address
    FROM projects p
    JOIN clients c ON c.id = p.client_id
    ORDER BY p.updated_at DESC
  `) as InvoiceProjectOption[]
}

export type InvoiceProjectOption = {
  id: number
  code: string
  name: string
  location: string | null
  project_amount: string
  client_id: number
  client_name: string
  client_phone: string
  client_email: string | null
  client_address: string | null
}

export async function getProjects(filters?: {
  status?: string
  section?: string
  priority?: string
  search?: string
}): Promise<Project[]> {
  const status = filters?.status && filters.status !== "all" ? filters.status : null
  const section = filters?.section && filters.section !== "all" ? filters.section : null
  const priority = filters?.priority && filters.priority !== "all" ? filters.priority : null
  const search = filters?.search?.trim() ? `%${filters.search.trim()}%` : null

  return (await sql`
    SELECT p.*, c.name AS client_name, c.phone AS client_phone, u.name AS assignee_name
    FROM projects p
    JOIN clients c ON c.id = p.client_id
    LEFT JOIN app_users u ON u.id = p.assigned_to
    WHERE (${status} IS NULL OR p.status = ${status})
      AND (${section} IS NULL OR p.section = ${section})
      AND (${priority} IS NULL OR p.priority = ${priority})
      AND (${search} IS NULL OR p.name LIKE ${search} OR p.code LIKE ${search} OR c.name LIKE ${search})
    ORDER BY p.updated_at DESC
  `) as Project[]
}

export async function getProjectsPaginated(
  filters: ProjectListFilters = {},
): Promise<PaginatedResult<Project>> {
  await ensureProjectAcmmoUpdates()
  const requestedPage = parsePage(filters.page)
  const pageSize = parsePageSize(filters.pageSize)
  const status = filters.status && filters.status !== "all" ? filters.status : null
  const section = filters.section && filters.section !== "all" ? filters.section : null
  const priority = filters.priority && filters.priority !== "all" ? filters.priority : null
  const listFilter = filters.filter && filters.filter !== "all" ? filters.filter : null
  const paymentStatus =
    filters.paymentStatus && filters.paymentStatus !== "all" ? filters.paymentStatus : null
  const search = buildSearchPattern(filters.search)

  const countRows = (await sql`
    SELECT COUNT(*) AS count
    FROM projects p
    JOIN clients c ON c.id = p.client_id
    WHERE (${status} IS NULL OR p.status = ${status})
      AND (${section} IS NULL OR p.section = ${section})
      AND (${priority} IS NULL OR p.priority = ${priority})
      AND (
        ${paymentStatus} IS NULL OR
        (${paymentStatus} = 'pending' AND p.payment_status IN ('Unpaid','Partially Paid') AND p.project_amount > 0) OR
        (${paymentStatus} != 'pending' AND p.payment_status = ${paymentStatus})
      )
      AND (
        ${listFilter} IS NULL OR
        (${listFilter} = 'attention' AND p.status IN ('Returned', 'Pending Review', 'Correction Required', 'Awaiting Assignment')) OR
        (${listFilter} = 'active' AND p.status IN ('Assigned', 'In Progress', 'Correction Required', 'Work Completed')) OR
        (${listFilter} = 'delayed' AND p.due_date < CURDATE() AND p.status NOT IN ('Closed', 'Completed', 'Cancelled')) OR
        (${listFilter} = 'site_visit_pending' AND p.site_visit_pending = 1) OR
        (${listFilter} = 'under_construction' AND p.under_construction = 1) OR
        (${listFilter} = 'plinth_inspection' AND (
          p.plinth_inspection = 1 OR EXISTS (
            SELECT 1 FROM workflow_steps ws
            WHERE ws.project_id = p.id
              AND ws.service_key = 'plinth_level_inspection'
              AND ws.step_status IN ('pending', 'active')
          )
        ))
      )
      AND (${search} IS NULL OR
        p.name LIKE ${search} OR
        p.code LIKE ${search} OR
        p.location LIKE ${search} OR
        p.status LIKE ${search} OR
        p.section LIKE ${search} OR
        p.invoice_number LIKE ${search} OR
        CAST(p.id AS CHAR) LIKE ${search} OR
        c.name LIKE ${search} OR
        c.phone LIKE ${search} OR
        c.email LIKE ${search})
  `) as { count: number }[]
  const total = toSafeNumber(countRows[0]?.count)
  const page = clampPage(requestedPage, total, pageSize)
  const offset = pageOffset(page, pageSize)

  const rows =
    pageSize === -1
      ? ((await sql`
          SELECT p.*, c.name AS client_name, c.phone AS client_phone, u.name AS assignee_name
          FROM projects p
          JOIN clients c ON c.id = p.client_id
          LEFT JOIN app_users u ON u.id = p.assigned_to
          WHERE (${status} IS NULL OR p.status = ${status})
            AND (${section} IS NULL OR p.section = ${section})
            AND (${priority} IS NULL OR p.priority = ${priority})
            AND (
              ${paymentStatus} IS NULL OR
              (${paymentStatus} = 'pending' AND p.payment_status IN ('Unpaid','Partially Paid') AND p.project_amount > 0) OR
              (${paymentStatus} != 'pending' AND p.payment_status = ${paymentStatus})
            )
            AND (
              ${listFilter} IS NULL OR
              (${listFilter} = 'attention' AND p.status IN ('Returned', 'Pending Review', 'Correction Required', 'Awaiting Assignment')) OR
              (${listFilter} = 'active' AND p.status IN ('Assigned', 'In Progress', 'Correction Required', 'Work Completed')) OR
              (${listFilter} = 'delayed' AND p.due_date < CURDATE() AND p.status NOT IN ('Closed', 'Completed', 'Cancelled')) OR
              (${listFilter} = 'site_visit_pending' AND p.site_visit_pending = 1) OR
              (${listFilter} = 'under_construction' AND p.under_construction = 1) OR
              (${listFilter} = 'plinth_inspection' AND (
                p.plinth_inspection = 1 OR EXISTS (
                  SELECT 1 FROM workflow_steps ws
                  WHERE ws.project_id = p.id
                    AND ws.service_key = 'plinth_level_inspection'
                    AND ws.step_status IN ('pending', 'active')
                )
              ))
            )
            AND (${search} IS NULL OR
              p.name LIKE ${search} OR
              p.code LIKE ${search} OR
              p.location LIKE ${search} OR
              p.status LIKE ${search} OR
              p.section LIKE ${search} OR
              p.invoice_number LIKE ${search} OR
              CAST(p.id AS CHAR) LIKE ${search} OR
              c.name LIKE ${search} OR
              c.phone LIKE ${search} OR
              c.email LIKE ${search})
          ORDER BY
            CASE p.priority WHEN 'High' THEN 0 WHEN 'Medium' THEN 1 ELSE 2 END,
            ISNULL(p.due_date), p.due_date,
            p.updated_at DESC
        `) as Project[])
      : ((await sql`
          SELECT p.*, c.name AS client_name, c.phone AS client_phone, u.name AS assignee_name
          FROM projects p
          JOIN clients c ON c.id = p.client_id
          LEFT JOIN app_users u ON u.id = p.assigned_to
          WHERE (${status} IS NULL OR p.status = ${status})
            AND (${section} IS NULL OR p.section = ${section})
            AND (${priority} IS NULL OR p.priority = ${priority})
            AND (
              ${paymentStatus} IS NULL OR
              (${paymentStatus} = 'pending' AND p.payment_status IN ('Unpaid','Partially Paid') AND p.project_amount > 0) OR
              (${paymentStatus} != 'pending' AND p.payment_status = ${paymentStatus})
            )
            AND (
              ${listFilter} IS NULL OR
              (${listFilter} = 'attention' AND p.status IN ('Returned', 'Pending Review', 'Correction Required', 'Awaiting Assignment')) OR
              (${listFilter} = 'active' AND p.status IN ('Assigned', 'In Progress', 'Correction Required', 'Work Completed')) OR
              (${listFilter} = 'delayed' AND p.due_date < CURDATE() AND p.status NOT IN ('Closed', 'Completed', 'Cancelled')) OR
              (${listFilter} = 'site_visit_pending' AND p.site_visit_pending = 1) OR
              (${listFilter} = 'under_construction' AND p.under_construction = 1) OR
              (${listFilter} = 'plinth_inspection' AND (
                p.plinth_inspection = 1 OR EXISTS (
                  SELECT 1 FROM workflow_steps ws
                  WHERE ws.project_id = p.id
                    AND ws.service_key = 'plinth_level_inspection'
                    AND ws.step_status IN ('pending', 'active')
                )
              ))
            )
            AND (${search} IS NULL OR
              p.name LIKE ${search} OR
              p.code LIKE ${search} OR
              p.location LIKE ${search} OR
              p.status LIKE ${search} OR
              p.section LIKE ${search} OR
              p.invoice_number LIKE ${search} OR
              CAST(p.id AS CHAR) LIKE ${search} OR
              c.name LIKE ${search} OR
              c.phone LIKE ${search} OR
              c.email LIKE ${search})
          ORDER BY
            CASE p.priority WHEN 'High' THEN 0 WHEN 'Medium' THEN 1 ELSE 2 END,
            ISNULL(p.due_date), p.due_date,
            p.updated_at DESC
          LIMIT ${pageSize} OFFSET ${offset}
        `) as Project[])

  return toPaginatedResult(rows, total, page, pageSize)
}

export async function getReturnedProjects(): Promise<Project[]> {
  return getAttentionProjects()
}

export async function getAttentionProjects(): Promise<Project[]> {
  return (await sql`
    SELECT p.*, c.name AS client_name, c.phone AS client_phone, u.name AS assignee_name
    FROM projects p
    JOIN clients c ON c.id = p.client_id
    LEFT JOIN app_users u ON u.id = p.assigned_to
    WHERE p.status IN ('Returned', 'Pending Review', 'Correction Required', 'Awaiting Assignment')
    ORDER BY
      CASE p.priority WHEN 'High' THEN 0 WHEN 'Medium' THEN 1 ELSE 2 END,
      ISNULL(p.due_date), p.due_date,
      p.updated_at DESC
  `) as Project[]
}

export async function getProjectsForUser(userId: number): Promise<Project[]> {
  const rows = (await sql`
    SELECT p.*, c.name AS client_name, c.phone AS client_phone, u.name AS assignee_name
    FROM projects p
    JOIN clients c ON c.id = p.client_id
    LEFT JOIN app_users u ON u.id = p.assigned_to
    WHERE (
      p.assigned_to = ${userId}
      OR EXISTS (
        SELECT 1 FROM project_assignees pa
        WHERE pa.project_id = p.id
          AND pa.user_id = ${userId}
      )
    )
      AND p.status NOT IN ('Closed', 'Completed', 'Returned')
    ORDER BY
      CASE p.priority WHEN 'High' THEN 0 WHEN 'Medium' THEN 1 ELSE 2 END,
      ISNULL(p.due_date), p.due_date
  `) as Project[]
  return attachSiteAssigneesMany(rows)
}

export async function getStaffAllProjects(userId: number, userName: string): Promise<Project[]> {
  const rows = (await sql`
    SELECT p.*, c.name AS client_name, c.phone AS client_phone, u.name AS assignee_name
    FROM projects p
    JOIN clients c ON c.id = p.client_id
    LEFT JOIN app_users u ON u.id = p.assigned_to
    WHERE p.id IN (
      SELECT id FROM projects WHERE assigned_to = ${userId}
      UNION
      SELECT pa.project_id
      FROM project_assignees pa
      WHERE pa.user_id = ${userId}
      UNION
      SELECT project_id FROM status_history WHERE created_by = ${userName}
      UNION
      SELECT project_id FROM return_history WHERE created_by = ${userName}
    )
    ORDER BY
      CASE p.priority WHEN 'High' THEN 0 WHEN 'Medium' THEN 1 ELSE 2 END,
      CASE p.status
        WHEN 'Correction Required' THEN 0
        WHEN 'Assigned' THEN 1
        WHEN 'In Progress' THEN 2
        WHEN 'Work Completed' THEN 3
        WHEN 'Pending Review' THEN 4
        ELSE 5
      END,
      ISNULL(p.due_date), p.due_date,
      p.updated_at DESC
  `) as Project[]
  return attachSiteAssigneesMany(rows)
}

export async function getStaffProjectsFiltered(
  userId: number,
  userName: string,
  filter?: string,
): Promise<Project[]> {
  const listFilter = filter && filter !== "all" ? filter : null
  const rows = (await sql`
    SELECT p.*, c.name AS client_name, c.phone AS client_phone, u.name AS assignee_name
    FROM projects p
    JOIN clients c ON c.id = p.client_id
    LEFT JOIN app_users u ON u.id = p.assigned_to
    WHERE (
      p.assigned_to = ${userId}
      OR EXISTS (SELECT 1 FROM project_assignees pa WHERE pa.project_id = p.id AND pa.user_id = ${userId})
      OR EXISTS (SELECT 1 FROM status_history sh WHERE sh.project_id = p.id AND sh.created_by = ${userName})
      OR EXISTS (SELECT 1 FROM return_history rh WHERE rh.project_id = p.id AND rh.created_by = ${userName})
    )
    AND (
      ${listFilter} IS NULL OR
      (
        (
          p.assigned_to = ${userId}
          OR EXISTS (SELECT 1 FROM project_assignees pa WHERE pa.project_id = p.id AND pa.user_id = ${userId})
        )
        AND (
          (${listFilter} = 'assigned' AND p.status NOT IN ('Closed', 'Completed', 'Cancelled')) OR
          (${listFilter} = 'awaiting_action' AND p.status IN ('Assigned', 'In Progress', 'Correction Required', 'Work Completed')) OR
          (${listFilter} = 'submitted_review' AND p.status = 'Pending Review') OR
          (${listFilter} = 'correction' AND p.status = 'Correction Required') OR
          (${listFilter} = 'overdue' AND p.due_date < CURDATE() AND p.status NOT IN ('Closed', 'Completed')) OR
          (${listFilter} = 'completed' AND p.status IN ('Closed', 'Completed'))
        )
      )
    )
    ORDER BY
      CASE p.priority WHEN 'High' THEN 0 WHEN 'Medium' THEN 1 ELSE 2 END,
      CASE p.status
        WHEN 'Correction Required' THEN 0
        WHEN 'Assigned' THEN 1
        WHEN 'In Progress' THEN 2
        WHEN 'Work Completed' THEN 3
        WHEN 'Pending Review' THEN 4
        ELSE 5
      END,
      ISNULL(p.due_date), p.due_date,
      p.updated_at DESC
  `) as Project[]
  return attachSiteAssigneesMany(rows)
}

export type UserActivityEvent = {
  id: string
  title: string
  note: string | null
  at: string
  kind: "status" | "return" | "assignment" | "review"
}

export async function getUserActivity(
  userId: number,
  userName: string,
  limit = 50,
): Promise<UserActivityEvent[]> {
  const [statusRows, returnRows, assignmentRows, reviewRows] = await Promise.all([
    sql`
      SELECT id, status, note, created_at
      FROM status_history
      WHERE created_by = ${userName}
      ORDER BY created_at DESC
      LIMIT ${limit}
    ` as Promise<{ id: number; status: string; note: string | null; created_at: string }[]>,
    sql`
      SELECT id, reason, notes, created_at
      FROM return_history
      WHERE created_by = ${userName}
      ORDER BY created_at DESC
      LIMIT ${limit}
    ` as Promise<{ id: number; reason: string; notes: string | null; created_at: string }[]>,
    sql`
      SELECT wa.id, p.name AS project_name, ws.label AS step_label, wa.created_at
      FROM workflow_assignments wa
      JOIN projects p ON p.id = wa.project_id
      JOIN workflow_steps ws ON ws.id = wa.workflow_step_id
      WHERE wa.user_id = ${userId}
      ORDER BY wa.created_at DESC
      LIMIT ${limit}
    ` as Promise<
      { id: number; project_name: string; step_label: string; created_at: string }[]
    >,
    sql`
      SELECT wr.id, p.name AS project_name, wr.decision, wr.note, wr.created_at
      FROM workflow_reviews wr
      JOIN projects p ON p.id = wr.project_id
      WHERE wr.reviewed_by = ${userId}
      ORDER BY wr.created_at DESC
      LIMIT ${limit}
    ` as Promise<
      {
        id: number
        project_name: string
        decision: string
        note: string | null
        created_at: string
      }[]
    >,
  ])

  const events: UserActivityEvent[] = [
    ...statusRows.map((row) => ({
      id: `status-${row.id}`,
      title: `Status → ${row.status}`,
      note: row.note,
      at: row.created_at,
      kind: "status" as const,
    })),
    ...returnRows.map((row) => ({
      id: `return-${row.id}`,
      title: `Returned: ${row.reason}`,
      note: row.notes,
      at: row.created_at,
      kind: "return" as const,
    })),
    ...assignmentRows.map((row) => ({
      id: `assign-${row.id}`,
      title: `Assigned to ${row.step_label} · ${row.project_name}`,
      note: null,
      at: row.created_at,
      kind: "assignment" as const,
    })),
    ...reviewRows.map((row) => ({
      id: `review-${row.id}`,
      title: `${row.decision} · ${row.project_name}`,
      note: row.note,
      at: row.created_at,
      kind: "review" as const,
    })),
  ]

  return events
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, limit)
}

export async function getStaffDashboardStats(userId: number, userName: string) {
  const rows = (await sql`
    SELECT
      SUM(CASE WHEN on_staff = 1 AND status NOT IN ('Closed','Completed','Cancelled') THEN 1 ELSE 0 END) AS assigned,
      SUM(CASE WHEN on_staff = 1 AND status IN ('Assigned','In Progress','Correction Required','Work Completed') THEN 1 ELSE 0 END) AS awaiting_action,
      SUM(CASE WHEN on_staff = 1 AND status = 'Pending Review' THEN 1 ELSE 0 END) AS submitted_review,
      SUM(CASE WHEN on_staff = 1 AND status = 'Correction Required' THEN 1 ELSE 0 END) AS correction,
      SUM(CASE WHEN on_staff = 1 AND status = 'Returned' THEN 1 ELSE 0 END) AS returned,
      SUM(CASE WHEN on_staff = 1 AND status IN ('Closed','Completed') THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN on_staff = 1 AND due_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY) AND status NOT IN ('Closed','Completed') THEN 1 ELSE 0 END) AS upcoming_deadlines,
      SUM(CASE WHEN on_staff = 1 AND due_date < CURDATE() AND status NOT IN ('Closed','Completed') THEN 1 ELSE 0 END) AS overdue,
      SUM(CASE WHEN on_staff = 1 AND status NOT IN ('Closed','Completed','Returned') THEN 1 ELSE 0 END) AS active,
      COUNT(*) AS total
    FROM (
      SELECT
        p.status,
        p.due_date,
        CASE
          WHEN p.assigned_to = ${userId}
            OR EXISTS (
              SELECT 1 FROM project_assignees pa
              WHERE pa.project_id = p.id AND pa.user_id = ${userId}
            )
          THEN 1 ELSE 0
        END AS on_staff
      FROM projects p
      WHERE p.assigned_to = ${userId}
        OR EXISTS (SELECT 1 FROM project_assignees pa WHERE pa.project_id = p.id AND pa.user_id = ${userId})
        OR EXISTS (SELECT 1 FROM status_history sh WHERE sh.project_id = p.id AND sh.created_by = ${userName})
        OR EXISTS (SELECT 1 FROM return_history rh WHERE rh.project_id = p.id AND rh.created_by = ${userName})
    ) staff_projects
  `) as {
    assigned: unknown
    awaiting_action: unknown
    submitted_review: unknown
    correction: unknown
    returned: unknown
    completed: unknown
    upcoming_deadlines: unknown
    overdue: unknown
    active: unknown
    total: unknown
  }[]
  const row = rows[0]
  return {
    assigned: toSafeNumber(row?.assigned),
    awaiting_action: toSafeNumber(row?.awaiting_action),
    submitted_review: toSafeNumber(row?.submitted_review),
    correction: toSafeNumber(row?.correction),
    returned: toSafeNumber(row?.returned),
    completed: toSafeNumber(row?.completed),
    upcoming_deadlines: toSafeNumber(row?.upcoming_deadlines),
    overdue: toSafeNumber(row?.overdue),
    active: toSafeNumber(row?.active),
    total: toSafeNumber(row?.total),
  }
}

export async function getDepartmentQueue(role: string): Promise<Project[]> {
  return getDepartmentQueueForRoles([role])
}

/** Department queue across one or more staff roles (multi-role employees). */
export async function getDepartmentQueueForRoles(roles: readonly string[]): Promise<Project[]> {
  const roleSection = await getRoleSectionMap()
  const sections = [
    ...new Set(
      roles
        .map((role) => roleSection[role])
        .filter((section): section is string => Boolean(section)),
    ),
  ]
  if (!sections.length) return []

  const results = await Promise.all(
    sections.map(
      (section) =>
        sql`
          SELECT p.*, c.name AS client_name, c.phone AS client_phone, u.name AS assignee_name
          FROM projects p
          JOIN clients c ON c.id = p.client_id
          LEFT JOIN app_users u ON u.id = p.assigned_to
          WHERE p.section = ${section}
            AND p.status IN ('New', 'Awaiting Assignment', 'Assigned', 'In Progress', 'Correction Required', 'Waiting for Documents')
            AND p.assigned_to IS NULL
          ORDER BY p.created_at ASC
        ` as Promise<Project[]>,
    ),
  )

  const seen = new Set<number>()
  const merged: Project[] = []
  for (const batch of results) {
    for (const project of batch) {
      if (seen.has(project.id)) continue
      seen.add(project.id)
      merged.push(project)
    }
  }
  merged.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
  return merged
}

export async function getProject(id: number): Promise<Project | null> {
  const rows = (await sql`
    SELECT p.*, c.name AS client_name, c.phone AS client_phone, u.name AS assignee_name
    FROM projects p
    JOIN clients c ON c.id = p.client_id
    LEFT JOIN app_users u ON u.id = p.assigned_to
    WHERE p.id = ${id} LIMIT 1
  `) as Project[]
  const project = rows[0]
  if (!project) return null
  return attachSiteAssignees(project)
}

/** Team assignees for a project. Optional stageKey filters to the active workflow step. */
export async function getProjectSiteAssignees(
  projectId: number,
  stageKey?: string | null,
): Promise<ProjectAssignee[]> {
  if (stageKey) {
    return (await sql`
      SELECT pa.user_id, pa.stage_key, u.name
      FROM project_assignees pa
      JOIN app_users u ON u.id = pa.user_id
      WHERE pa.project_id = ${projectId} AND pa.stage_key = ${stageKey}
      ORDER BY u.name
    `) as ProjectAssignee[]
  }
  return (await sql`
    SELECT pa.user_id, pa.stage_key, u.name
    FROM project_assignees pa
    JOIN app_users u ON u.id = pa.user_id
    WHERE pa.project_id = ${projectId}
    ORDER BY u.name
  `) as ProjectAssignee[]
}

async function resolveAssigneeStageKey(project: Project): Promise<string | null> {
  if (!project.current_workflow_step_id) return null
  const rows = (await sql`
    SELECT service_key, step_key, step_type
    FROM workflow_steps
    WHERE id = ${project.current_workflow_step_id}
    LIMIT 1
  `) as { service_key: string | null; step_key: string; step_type: string }[]
  const step = rows[0]
  if (!step) return null
  return step.service_key ?? step.step_key
}

async function attachSiteAssignees(project: Project): Promise<Project> {
  const stageKey = await resolveAssigneeStageKey(project)
  let assignees = await getProjectSiteAssignees(project.id, stageKey)
  // Backward compatible: older site survey rows may still use legacy site_visit key
  if (!assignees.length && stageKey === "site_survey") {
    assignees = await getProjectSiteAssignees(project.id, "site_visit")
  }
  if (!assignees.length && !stageKey) {
    assignees = await getProjectSiteAssignees(project.id)
  }
  // Unique by user_id for ownership / display
  const seen = new Set<number>()
  const unique = assignees.filter((a) => {
    if (seen.has(a.user_id)) return false
    seen.add(a.user_id)
    return true
  })
  return {
    ...project,
    site_assignee_ids: unique.map((a) => a.user_id),
    site_assignee_names: unique.map((a) => a.name),
  }
}

async function attachSiteAssigneesMany(projects: Project[]): Promise<Project[]> {
  return Promise.all(projects.map((project) => attachSiteAssignees(project)))
}

export async function getProjectsByClient(clientId: number): Promise<Project[]> {
  return (await sql`
    SELECT p.*, c.name AS client_name, c.phone AS client_phone, u.name AS assignee_name
    FROM projects p
    JOIN clients c ON c.id = p.client_id
    LEFT JOIN app_users u ON u.id = p.assigned_to
    WHERE p.client_id = ${clientId}
    ORDER BY p.created_at DESC
  `) as Project[]
}

// ---------------------------------------------------------------------------
// Project sub-resources
// ---------------------------------------------------------------------------

export async function getStatusHistory(projectId: number): Promise<StatusHistory[]> {
  return (await sql`
    SELECT * FROM status_history WHERE project_id = ${projectId} ORDER BY created_at DESC
  `) as StatusHistory[]
}

export async function getReturnHistory(projectId: number): Promise<ReturnHistory[]> {
  return (await sql`
    SELECT * FROM return_history WHERE project_id = ${projectId} ORDER BY created_at DESC
  `) as ReturnHistory[]
}

export async function getProjectFiles(projectId: number): Promise<ProjectFile[]> {
  return (await sql`
    SELECT f.*, u.name AS uploader_name
    FROM project_files f
    LEFT JOIN app_users u ON u.id = f.uploaded_by
    WHERE f.project_id = ${projectId}
    ORDER BY f.created_at DESC
  `) as ProjectFile[]
}

export async function getChecklist(projectId: number): Promise<ChecklistItem[]> {
  return (await sql`
    SELECT * FROM checklist_items WHERE project_id = ${projectId} ORDER BY id
  `) as ChecklistItem[]
}

export async function getProjectKmapAreas(projectId: number): Promise<ProjectKmapArea[]> {
  return (await sql`
    SELECT * FROM project_kmap_areas WHERE project_id = ${projectId} ORDER BY id
  `) as ProjectKmapArea[]
}

export async function getPayments(projectId: number): Promise<Payment[]> {
  return (await sql`
    SELECT pay.*, u.name AS recorder_name
    FROM payments pay
    LEFT JOIN app_users u ON u.id = pay.recorded_by
    WHERE pay.project_id = ${projectId}
    ORDER BY pay.created_at DESC
  `) as Payment[]
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export async function getNotifications(userId: number): Promise<Notification[]> {
  return (await sql`
    SELECT * FROM notifications WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 50
  `) as Notification[]
}

export async function getUnreadCount(userId: number): Promise<number> {
  const rows = (await sql`
    SELECT COUNT(*) AS count FROM notifications
    WHERE user_id = ${userId} AND \`read\` = false
  `) as { count: number }[]
  return toSafeNumber(rows[0]?.count)
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

export type PaymentWithProject = Payment & {
  project_name: string
  project_code: string
  client_name: string
  invoice_id?: number | null
  source?: "project" | "invoice"
}

export async function getRecentPayments(
  limitParam = 5,
): Promise<(Payment & { project_name: string; project_code: string; invoice_id?: number | null; source?: "project" | "invoice" })[]> {
  const limit = Number(limitParam) || 5
  return (await sql`
    SELECT * FROM (
      SELECT
        pay.id, pay.project_id, pay.amount, pay.method, pay.note, pay.recorded_by, pay.created_at,
        p.name AS project_name, p.code AS project_code, c.name AS client_name,
        CAST(NULL AS UNSIGNED) AS invoice_id, 'project' AS source
      FROM payments pay
      JOIN projects p ON p.id = pay.project_id
      JOIN clients c ON c.id = p.client_id
      UNION ALL
      SELECT
        ip.id, i.project_id, ip.amount, ip.method,
        COALESCE(ip.notes, i.invoice_number) AS note, ip.recorded_by,
        COALESCE(ip.created_at, ip.payment_date) AS created_at,
        COALESCE(p.name, i.project_name, i.invoice_number) AS project_name,
        COALESCE(p.code, i.invoice_number) AS project_code,
        COALESCE(c.name, i.client_name) AS client_name,
        i.id AS invoice_id, 'invoice' AS source
      FROM invoice_payments ip
      JOIN invoices i ON i.id = ip.invoice_id
      LEFT JOIN projects p ON p.id = i.project_id
      LEFT JOIN clients c ON c.id = p.client_id
      WHERE i.status != 'Cancelled'
    ) unified_payments
    ORDER BY created_at DESC
    LIMIT ${limit}
  `) as (Payment & { project_name: string; project_code: string; invoice_id?: number | null; source?: "project" | "invoice" })[]
}

export async function getAllPayments(limitParam = 50): Promise<
  (Payment & { project_name: string; project_code: string; client_name: string })[]
> {
  const limit = Number(limitParam) || 50
  return (await sql`
    SELECT * FROM (
      SELECT
        pay.id, pay.project_id, pay.amount, pay.method, pay.note, pay.recorded_by, pay.created_at,
        p.name AS project_name, p.code AS project_code, c.name AS client_name
      FROM payments pay
      JOIN projects p ON p.id = pay.project_id
      JOIN clients c ON c.id = p.client_id
      UNION ALL
      SELECT
        ip.id, i.project_id, ip.amount, ip.method,
        COALESCE(ip.notes, i.invoice_number) AS note, ip.recorded_by,
        COALESCE(ip.created_at, ip.payment_date) AS created_at,
        COALESCE(p.name, i.project_name, i.invoice_number) AS project_name,
        COALESCE(p.code, i.invoice_number) AS project_code,
        COALESCE(c.name, i.client_name) AS client_name
      FROM invoice_payments ip
      JOIN invoices i ON i.id = ip.invoice_id
      LEFT JOIN projects p ON p.id = i.project_id
      LEFT JOIN clients c ON c.id = p.client_id
      WHERE i.status != 'Cancelled'
    ) unified_payments
    ORDER BY created_at DESC
    LIMIT ${limit}
  `) as (Payment & { project_name: string; project_code: string; client_name: string })[]
}

export async function getPaymentsPaginated(
  params: PaginationParams = {},
): Promise<PaginatedResult<PaymentWithProject>> {
  const requestedPage = parsePage(params.page)
  const pageSize = parsePageSize(params.pageSize)
  const search = buildSearchPattern(params.search)

  const countRows = (await sql`
    SELECT COUNT(*) AS count
    FROM (
      SELECT
        pay.id, p.name AS project_name, p.code AS project_code, c.name AS client_name,
        c.phone AS client_phone, c.email AS client_email, pay.method, pay.note, pay.amount
      FROM payments pay
      JOIN projects p ON p.id = pay.project_id
      JOIN clients c ON c.id = p.client_id
      UNION ALL
      SELECT
        ip.id,
        COALESCE(p.name, i.project_name, i.invoice_number) AS project_name,
        COALESCE(p.code, i.invoice_number) AS project_code,
        COALESCE(c.name, i.client_name) AS client_name,
        COALESCE(c.phone, i.client_phone) AS client_phone,
        COALESCE(c.email, i.client_email) AS client_email,
        ip.method,
        COALESCE(ip.notes, i.invoice_number) AS note,
        ip.amount
      FROM invoice_payments ip
      JOIN invoices i ON i.id = ip.invoice_id
      LEFT JOIN projects p ON p.id = i.project_id
      LEFT JOIN clients c ON c.id = p.client_id
      WHERE i.status != 'Cancelled'
    ) u
    WHERE (${search} IS NULL OR
      u.project_name LIKE ${search} OR
      u.project_code LIKE ${search} OR
      u.client_name LIKE ${search} OR
      u.client_phone LIKE ${search} OR
      u.client_email LIKE ${search} OR
      u.method LIKE ${search} OR
      u.note LIKE ${search} OR
      CAST(u.id AS CHAR) LIKE ${search} OR
      CAST(u.amount AS CHAR) LIKE ${search})
  `) as { count: number }[]
  const total = toSafeNumber(countRows[0]?.count)
  const page = clampPage(requestedPage, total, pageSize)
  const offset = pageOffset(page, pageSize)

  const rows =
    pageSize === -1
      ? ((await sql`
          SELECT * FROM (
            SELECT
              pay.id, pay.project_id, pay.amount, pay.method, pay.note, pay.recorded_by, pay.created_at,
              p.name AS project_name, p.code AS project_code, c.name AS client_name,
              c.phone AS client_phone, c.email AS client_email,
              CAST(NULL AS UNSIGNED) AS invoice_id, 'project' AS source
            FROM payments pay
            JOIN projects p ON p.id = pay.project_id
            JOIN clients c ON c.id = p.client_id
            UNION ALL
            SELECT
              ip.id, i.project_id, ip.amount, ip.method,
              COALESCE(ip.notes, i.invoice_number) AS note, ip.recorded_by,
              COALESCE(ip.created_at, ip.payment_date) AS created_at,
              COALESCE(p.name, i.project_name, i.invoice_number) AS project_name,
              COALESCE(p.code, i.invoice_number) AS project_code,
              COALESCE(c.name, i.client_name) AS client_name,
              COALESCE(c.phone, i.client_phone) AS client_phone,
              COALESCE(c.email, i.client_email) AS client_email,
              i.id AS invoice_id, 'invoice' AS source
            FROM invoice_payments ip
            JOIN invoices i ON i.id = ip.invoice_id
            LEFT JOIN projects p ON p.id = i.project_id
            LEFT JOIN clients c ON c.id = p.client_id
            WHERE i.status != 'Cancelled'
          ) u
          WHERE (${search} IS NULL OR
            u.project_name LIKE ${search} OR
            u.project_code LIKE ${search} OR
            u.client_name LIKE ${search} OR
            u.client_phone LIKE ${search} OR
            u.client_email LIKE ${search} OR
            u.method LIKE ${search} OR
            u.note LIKE ${search} OR
            CAST(u.id AS CHAR) LIKE ${search} OR
            CAST(u.amount AS CHAR) LIKE ${search})
          ORDER BY u.created_at DESC
        `) as PaymentWithProject[])
      : ((await sql`
          SELECT * FROM (
            SELECT
              pay.id, pay.project_id, pay.amount, pay.method, pay.note, pay.recorded_by, pay.created_at,
              p.name AS project_name, p.code AS project_code, c.name AS client_name,
              c.phone AS client_phone, c.email AS client_email,
              CAST(NULL AS UNSIGNED) AS invoice_id, 'project' AS source
            FROM payments pay
            JOIN projects p ON p.id = pay.project_id
            JOIN clients c ON c.id = p.client_id
            UNION ALL
            SELECT
              ip.id, i.project_id, ip.amount, ip.method,
              COALESCE(ip.notes, i.invoice_number) AS note, ip.recorded_by,
              COALESCE(ip.created_at, ip.payment_date) AS created_at,
              COALESCE(p.name, i.project_name, i.invoice_number) AS project_name,
              COALESCE(p.code, i.invoice_number) AS project_code,
              COALESCE(c.name, i.client_name) AS client_name,
              COALESCE(c.phone, i.client_phone) AS client_phone,
              COALESCE(c.email, i.client_email) AS client_email,
              i.id AS invoice_id, 'invoice' AS source
            FROM invoice_payments ip
            JOIN invoices i ON i.id = ip.invoice_id
            LEFT JOIN projects p ON p.id = i.project_id
            LEFT JOIN clients c ON c.id = p.client_id
            WHERE i.status != 'Cancelled'
          ) u
          WHERE (${search} IS NULL OR
            u.project_name LIKE ${search} OR
            u.project_code LIKE ${search} OR
            u.client_name LIKE ${search} OR
            u.client_phone LIKE ${search} OR
            u.client_email LIKE ${search} OR
            u.method LIKE ${search} OR
            u.note LIKE ${search} OR
            CAST(u.id AS CHAR) LIKE ${search} OR
            CAST(u.amount AS CHAR) LIKE ${search})
          ORDER BY u.created_at DESC
          LIMIT ${pageSize} OFFSET ${offset}
        `) as PaymentWithProject[])

  return toPaginatedResult(rows, total, page, pageSize)
}

// ---------------------------------------------------------------------------
// Dashboard & analytics
// ---------------------------------------------------------------------------

export async function getStaffPerformance(): Promise<
  { name: string; role: string; assigned: number; completed: number }[]
> {
  return (await sql`
    SELECT
      u.name,
      u.role,
      SUM(CASE WHEN p.status NOT IN ('Closed','Completed') THEN 1 ELSE 0 END) AS assigned,
      SUM(CASE WHEN p.status IN ('Closed','Completed') THEN 1 ELSE 0 END) AS completed
    FROM app_users u
    LEFT JOIN projects p ON p.assigned_to = u.id
    WHERE u.role NOT IN ('Acmmo Admin', 'Super Admin', 'Admin')
    GROUP BY u.id, u.name, u.role
    ORDER BY assigned DESC
  `) as { name: string; role: string; assigned: number; completed: number }[]
}

export async function getRecentAuditLogs(limitParam = 10): Promise<AuditLog[]> {
  const limit = Number(limitParam) || 10
  return (await sql`
    SELECT a.*, u.name AS user_name
    FROM audit_logs a
    LEFT JOIN app_users u ON u.id = a.user_id
    ORDER BY a.created_at DESC
    LIMIT ${limit}
  `) as AuditLog[]
}

export interface DashboardStats {
  totalClients: number
  total: number
  active: number
  newProjects: number
  awaitingAssignment: number
  pending: number
  pendingReview: number
  correctionRequired: number
  waitingForClient: number
  waitingForGovernment: number
  waitingForPayment: number
  delayed: number
  siteVisitPending: number
  underConstruction: number
  plinthInspection: number
  completedToday: number
  completedThisMonth: number
  closed: number
  returned: number
  completed: number
  paymentsPending: number
  todaysTasks: number
  totalRevenue: number
  monthlyRevenue: number
  outstanding: number
  bySection: { section: string; count: number }[]
  byStatus: { status: string; count: number }[]
}

export async function getDashboardStats(): Promise<DashboardStats> {
  await ensureProjectAcmmoUpdates()
  const totals = (await sql`
    SELECT
      COUNT(*) AS total,
      COALESCE(SUM(CASE WHEN status IN ('Assigned','In Progress','Correction Required','Work Completed') THEN 1 ELSE 0 END), 0) AS active,
      COALESCE(SUM(CASE WHEN status = 'New' THEN 1 ELSE 0 END), 0) AS new_projects,
      COALESCE(SUM(CASE WHEN status = 'Awaiting Assignment' THEN 1 ELSE 0 END), 0) AS awaiting_assignment,
      COALESCE(SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END), 0) AS pending,
      COALESCE(SUM(CASE WHEN status = 'Pending Review' THEN 1 ELSE 0 END), 0) AS pending_review,
      COALESCE(SUM(CASE WHEN status = 'Correction Required' THEN 1 ELSE 0 END), 0) AS correction_required,
      COALESCE(SUM(CASE WHEN status = 'Waiting for Client' THEN 1 ELSE 0 END), 0) AS waiting_for_client,
      COALESCE(SUM(CASE WHEN status = 'Waiting for Government Approval' THEN 1 ELSE 0 END), 0) AS waiting_for_government,
      COALESCE(SUM(CASE WHEN status = 'Waiting for Payment' THEN 1 ELSE 0 END), 0) AS waiting_for_payment,
      COALESCE(SUM(CASE WHEN due_date < CURDATE() AND status NOT IN ('Closed','Completed','Cancelled') THEN 1 ELSE 0 END), 0) AS \`delayed\`,
      COALESCE(SUM(CASE WHEN site_visit_pending = 1 THEN 1 ELSE 0 END), 0) AS site_visit_pending,
      COALESCE(SUM(CASE WHEN under_construction = 1 THEN 1 ELSE 0 END), 0) AS under_construction,
      COALESCE(SUM(CASE WHEN plinth_inspection = 1 OR EXISTS (
        SELECT 1 FROM workflow_steps ws
        WHERE ws.project_id = projects.id
          AND ws.service_key = 'plinth_level_inspection'
          AND ws.step_status IN ('pending', 'active')
      ) THEN 1 ELSE 0 END), 0) AS plinth_inspection,
      COALESCE(SUM(CASE WHEN status IN ('Completed','Closed') AND DATE(updated_at) = CURDATE() THEN 1 ELSE 0 END), 0) AS completed_today,
      COALESCE(SUM(CASE WHEN status IN ('Completed','Closed') AND updated_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01') THEN 1 ELSE 0 END), 0) AS completed_this_month,
      COALESCE(SUM(CASE WHEN status = 'Closed' THEN 1 ELSE 0 END), 0) AS closed,
      COALESCE(SUM(CASE WHEN status = 'Returned' THEN 1 ELSE 0 END), 0) AS returned,
      COALESCE(SUM(CASE WHEN status IN ('Completed','Closed') THEN 1 ELSE 0 END), 0) AS completed,
      COALESCE(SUM(CASE WHEN payment_status IN ('Unpaid','Partially Paid') AND project_amount > 0 THEN 1 ELSE 0 END), 0) AS payments_pending,
      COALESCE(SUM(CASE WHEN due_date = CURDATE() AND status NOT IN ('Closed','Completed') THEN 1 ELSE 0 END), 0) AS todays_tasks,
      COALESCE(SUM(advance_received), 0) AS total_revenue,
      COALESCE(SUM(project_amount - advance_received), 0) AS outstanding
    FROM projects
  `) as Record<string, number>[]

  const billingMoney = await getBillingOverview()

  const monthly = (await sql`
    SELECT COALESCE(SUM(amount), 0) AS revenue FROM (
      SELECT amount FROM payments
      WHERE created_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')
      UNION ALL
      SELECT ip.amount
      FROM invoice_payments ip
      JOIN invoices i ON i.id = ip.invoice_id
      WHERE i.status != 'Cancelled'
        AND COALESCE(ip.payment_date, DATE(ip.created_at)) >= DATE_FORMAT(CURDATE(), '%Y-%m-01')
    ) m
  `) as { revenue: number }[]

  const [bySectionRows, activeDepartments, byStatus] = await Promise.all([
    sql`
      SELECT section, COUNT(*) AS count FROM projects
      WHERE status NOT IN ('Closed')
      GROUP BY section
    ` as Promise<{ section: string; count: number }[]>,
    listDepartments({ activeOnly: true }),
    sql`
      SELECT status, COUNT(*) AS count FROM projects GROUP BY status
    ` as Promise<{ status: string; count: number }[]>,
  ])

  const sectionCounts = new Map<string, number>()
  for (const dept of activeDepartments) {
    sectionCounts.set(dept.name, 0)
  }
  for (const row of bySectionRows) {
    if (!row.section) continue
    sectionCounts.set(
      row.section,
      (sectionCounts.get(row.section) ?? 0) + toSafeNumber(row.count),
    )
  }
  const bySection = Array.from(sectionCounts.entries()).map(([section, count]) => ({
    section,
    count,
  }))

  const clientCount = await getClientCount()
  const t = totals[0] ?? {}

  return {
    totalClients: clientCount,
    total: toSafeNumber(t.total),
    active: toSafeNumber(t.active),
    newProjects: toSafeNumber(t.new_projects),
    awaitingAssignment: toSafeNumber(t.awaiting_assignment),
    pending: toSafeNumber(t.pending),
    pendingReview: toSafeNumber(t.pending_review),
    correctionRequired: toSafeNumber(t.correction_required),
    waitingForClient: toSafeNumber(t.waiting_for_client),
    waitingForGovernment: toSafeNumber(t.waiting_for_government),
    waitingForPayment: toSafeNumber(t.waiting_for_payment),
    delayed: toSafeNumber(t.delayed),
    siteVisitPending: toSafeNumber(t.site_visit_pending),
    underConstruction: toSafeNumber(t.under_construction),
    plinthInspection: toSafeNumber(t.plinth_inspection),
    completedToday: toSafeNumber(t.completed_today),
    completedThisMonth: toSafeNumber(t.completed_this_month),
    closed: toSafeNumber(t.closed),
    returned: toSafeNumber(t.returned),
    completed: toSafeNumber(t.completed),
    paymentsPending: toSafeNumber(t.payments_pending),
    todaysTasks: toSafeNumber(t.todays_tasks),
    totalRevenue: billingMoney.advanceReceived,
    monthlyRevenue: toSafeNumber(monthly[0]?.revenue),
    outstanding: billingMoney.balanceDue,
    bySection: bySection.map((r) => ({
      section: r.section,
      count: toSafeNumber(r.count),
    })),
    byStatus: byStatus.map((r) => ({
      status: r.status,
      count: toSafeNumber(r.count),
    })),
  }
}

/**
 * Monthly revenue trend using a MySQL 8.0 recursive CTE.
 * Generates `months` data points from (months-1) months ago through today.
 */
export async function getMonthlyRevenueTrend(
  months = 6,
): Promise<{ month: string; revenue: number; projects: number }[]> {
  const monthsBack = months - 1
  const rows = (await sql`
    WITH RECURSIVE month_series (month_start) AS (
      SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL ${monthsBack} MONTH), '%Y-%m-01')
      UNION ALL
      SELECT DATE_FORMAT(DATE_ADD(month_start, INTERVAL 1 MONTH), '%Y-%m-01')
      FROM month_series
      WHERE month_start < DATE_FORMAT(CURDATE(), '%Y-%m-01')
    )
    SELECT
      DATE_FORMAT(m.month_start, '%b %y') AS month,
      COALESCE(SUM(pay.amount), 0)        AS revenue,
      COUNT(DISTINCT pay.project_id)      AS projects
    FROM month_series m
    LEFT JOIN (
      SELECT amount, project_id, DATE_FORMAT(created_at, '%Y-%m-01') AS month_start
      FROM payments
      UNION ALL
      SELECT ip.amount, i.project_id,
        DATE_FORMAT(COALESCE(ip.payment_date, ip.created_at), '%Y-%m-01') AS month_start
      FROM invoice_payments ip
      JOIN invoices i ON i.id = ip.invoice_id
      WHERE i.status != 'Cancelled'
    ) pay ON pay.month_start = m.month_start
    GROUP BY m.month_start
    ORDER BY m.month_start
  `) as { month: string; revenue: number; projects: number }[]

  return rows.map((r) => ({
    month: r.month,
    revenue: toSafeNumber(r.revenue),
    projects: toSafeNumber(r.projects),
  }))
}

export async function getMonthlyProjectsTrend(
  months = 12,
): Promise<{ month: string; created: number; completed: number }[]> {
  const monthsBack = months - 1
  const rows = (await sql`
    WITH RECURSIVE month_series (month_start) AS (
      SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL ${monthsBack} MONTH), '%Y-%m-01')
      UNION ALL
      SELECT DATE_FORMAT(DATE_ADD(month_start, INTERVAL 1 MONTH), '%Y-%m-01')
      FROM month_series
      WHERE month_start < DATE_FORMAT(CURDATE(), '%Y-%m-01')
    )
    SELECT
      DATE_FORMAT(m.month_start, '%b %y') AS month,
      COALESCE(c.cnt, 0)                  AS created,
      COALESCE(d.cnt, 0)                  AS completed
    FROM month_series m
    LEFT JOIN (
      SELECT DATE_FORMAT(created_at, '%Y-%m-01') AS month_start, COUNT(*) AS cnt
      FROM projects
      WHERE status != 'Cancelled'
      GROUP BY DATE_FORMAT(created_at, '%Y-%m-01')
    ) c ON c.month_start = m.month_start
    LEFT JOIN (
      SELECT DATE_FORMAT(updated_at, '%Y-%m-01') AS month_start, COUNT(*) AS cnt
      FROM projects
      WHERE status IN ('Completed', 'Closed')
      GROUP BY DATE_FORMAT(updated_at, '%Y-%m-01')
    ) d ON d.month_start = m.month_start
    ORDER BY m.month_start
  `) as { month: string; created: number; completed: number }[]

  return rows.map((r) => ({
    month: r.month,
    created: toSafeNumber(r.created),
    completed: toSafeNumber(r.completed),
  }))
}

export async function getProjectsByType(): Promise<{ type: string; count: number }[]> {
  const rows = (await sql`
    SELECT COALESCE(NULLIF(TRIM(type), ''), 'Residential') AS type, COUNT(*) AS count
    FROM projects
    WHERE status != 'Cancelled'
    GROUP BY COALESCE(NULLIF(TRIM(type), ''), 'Residential')
    ORDER BY count DESC
  `) as { type: string; count: number }[]

  return rows.map((r) => ({
    type: r.type,
    count: toSafeNumber(r.count),
  }))
}

function isoDay(value: unknown): string {
  return String(value ?? "").slice(0, 10)
}

function addIsoDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + days))
  return date.toISOString().slice(0, 10)
}

function eachIsoDay(startDay: string, today: string): string[] {
  const days: string[] = []
  for (let offset = 0; offset < 8; offset++) {
    const day = addIsoDays(startDay, offset)
    days.push(day)
    if (day === today) break
  }
  return days
}

/**
 * 7-day sparkline data. Built in JS so mysql2 prepared statements do not
 * hit MySQL's "Unknown column 'd.day'" bug with correlated CTE subqueries.
 */
export async function getKpiSparklines(): Promise<{
  clients: number[]
  projects: number[]
  revenue: number[]
}> {
  const empty = { clients: [0, 0, 0, 0, 0, 0, 0], projects: [0, 0, 0, 0, 0, 0, 0], revenue: [0, 0, 0, 0, 0, 0, 0] }
  try {
    await ensureClientExtraColumns()
    const bounds = (await sql`
      SELECT
        DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 6 DAY), '%Y-%m-%d') AS start_day,
        DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today
    `) as { start_day: string; today: string }[]
    const startDay = isoDay(bounds[0]?.start_day)
    const today = isoDay(bounds[0]?.today)
    if (!startDay || !today) return empty

    const days = eachIsoDay(startDay, today)

    const [clientRows, projectRows, revenueRows] = await Promise.all([
      sql`
        SELECT DATE(created_at) AS day, COUNT(*) AS cnt
        FROM clients
        WHERE COALESCE(source, 'office') <> 'finance'
        GROUP BY DATE(created_at)
      ` as Promise<{ day: string; cnt: number }[]>,
      sql`
        SELECT DATE(created_at) AS day, COUNT(*) AS cnt
        FROM projects
        WHERE status NOT IN ('Closed','Completed')
        GROUP BY DATE(created_at)
      ` as Promise<{ day: string; cnt: number }[]>,
      sql`
        SELECT day, SUM(amount) AS amount
        FROM (
          SELECT DATE(created_at) AS day, amount FROM payments
          UNION ALL
          SELECT DATE(COALESCE(ip.payment_date, ip.created_at)) AS day, ip.amount
          FROM invoice_payments ip
          JOIN invoices i ON i.id = ip.invoice_id
          WHERE i.status != 'Cancelled'
        ) pay
        GROUP BY day
      ` as Promise<{ day: string; amount: number }[]>,
    ])

    const sumThrough = (rows: { day: string; cnt: number }[], upTo: string) =>
      rows.reduce((sum, row) => (isoDay(row.day) <= upTo ? sum + toSafeNumber(row.cnt) : sum), 0)

    const amountOn = (rows: { day: string; amount: number }[], day: string) =>
      rows.reduce((sum, row) => (isoDay(row.day) === day ? sum + toSafeNumber(row.amount) : sum), 0)

    return {
      clients: days.map((day) => sumThrough(clientRows, day)),
      projects: days.map((day) => sumThrough(projectRows, day)),
      revenue: days.map((day) => amountOn(revenueRows, day)),
    }
  } catch (error) {
    console.error("[dashboard] getKpiSparklines failed:", error)
    return empty
  }
}

export interface BillingOverview {
  totalAmount: number
  advanceReceived: number
  balanceDue: number
  paidProjects: number
  partialProjects: number
  unpaidProjects: number
}

export async function getBillingOverview(): Promise<BillingOverview> {
  const projectRows = (await sql`
    SELECT
      COALESCE(SUM(p.project_amount), 0) AS total_amount,
      COALESCE(SUM(p.advance_received), 0) AS advance_received,
      COALESCE(SUM(p.project_amount - p.advance_received), 0) AS balance_due,
      COALESCE(SUM(CASE WHEN p.payment_status = 'Paid'           THEN 1 ELSE 0 END), 0) AS paid_projects,
      COALESCE(SUM(CASE WHEN p.payment_status = 'Partially Paid' THEN 1 ELSE 0 END), 0) AS partial_projects,
      COALESCE(SUM(CASE WHEN p.payment_status = 'Unpaid'         THEN 1 ELSE 0 END), 0) AS unpaid_projects
    FROM projects p
    WHERE p.project_amount > 0
      AND NOT EXISTS (
        SELECT 1 FROM invoices i
        WHERE i.project_id = p.id AND i.status != 'Cancelled'
      )
  `) as Record<string, number>[]

  const invoice = await getInvoiceOverview()
  const p = projectRows[0] ?? {}
  const hasInvoices = invoice.totalInvoices > 0

  return {
    totalAmount: toSafeNumber(p.total_amount) + invoice.totalBilled,
    advanceReceived: toSafeNumber(p.advance_received) + invoice.totalCollected,
    balanceDue: toSafeNumber(p.balance_due) + invoice.outstanding,
    paidProjects: hasInvoices ? invoice.paidCount : toSafeNumber(p.paid_projects),
    partialProjects: hasInvoices ? invoice.partialCount : toSafeNumber(p.partial_projects),
    unpaidProjects: hasInvoices ? invoice.unpaidCount : toSafeNumber(p.unpaid_projects),
  }
}

export async function getDepartmentStats(): Promise<DepartmentRow[]> {
  const departments = await listDepartments({ includeInactive: true })
  const rows: DepartmentRow[] = []

  for (const dept of departments) {
    const projectCounts = (await sql`
      SELECT
        SUM(CASE WHEN status NOT IN ('Closed','Completed') THEN 1 ELSE 0 END) AS active,
        SUM(CASE WHEN status IN ('Closed','Completed') THEN 1 ELSE 0 END) AS completed
      FROM projects
      WHERE section = ${dept.name}
    `) as { active: number | null; completed: number | null }[]

    const staffCounts = (await sql`
      SELECT COUNT(DISTINCT u.id) AS staff
      FROM app_users u
      LEFT JOIN staff_roles sr ON sr.user_id = u.id
      WHERE u.active = 1
        AND u.role NOT IN ('Acmmo Admin', 'Super Admin', 'Admin')
        AND (
          u.role = ${dept.role_label}
          OR sr.role_key = ${dept.role_key}
        )
    `) as { staff: number }[]

    rows.push({
      id: dept.id,
      section: dept.name,
      role_label: dept.role_label,
      role_key: dept.role_key,
      sort_order: dept.sort_order,
      active_flag: dept.active,
      active: Number(projectCounts[0]?.active ?? 0),
      completed: Number(projectCounts[0]?.completed ?? 0),
      staff: Number(staffCounts[0]?.staff ?? 0),
    })
  }

  return rows
}

export async function getDepartmentsPaginated(
  params: PaginationParams = {},
): Promise<PaginatedResult<DepartmentRow>> {
  const requestedPage = parsePage(params.page)
  const pageSize = parsePageSize(params.pageSize)
  const searchTerm = params.search?.trim().toLowerCase() ?? ""

  const allRows = await getDepartmentStats()
  const filtered = searchTerm
    ? allRows.filter(
        (row) =>
          row.section.toLowerCase().includes(searchTerm) ||
          row.role_label.toLowerCase().includes(searchTerm) ||
          String(row.active).includes(searchTerm) ||
          String(row.completed).includes(searchTerm) ||
          String(row.staff).includes(searchTerm),
      )
    : allRows
  const total = filtered.length
  const page = clampPage(requestedPage, total, pageSize)
  const offset = pageOffset(page, pageSize)

  const rows = pageSize === -1 ? filtered : filtered.slice(offset, offset + pageSize)
  return toPaginatedResult(rows, total, page, pageSize)
}

export interface ServiceRow {
  id: number
  service_key: string
  label: string
  section: string
  role: string
  sort_order: number
  active: boolean
  project_count: number
}

export async function getServicesPaginated(
  params: PaginationParams = {},
): Promise<PaginatedResult<ServiceRow>> {
  const requestedPage = parsePage(params.page)
  const pageSize = parsePageSize(params.pageSize)
  const searchTerm = params.search?.trim().toLowerCase() ?? ""

  const services = await listProjectServices({ includeInactive: true })

  const rows: ServiceRow[] = []
  for (const service of services) {
    let project_count = 0
    try {
      const counts = (await sql`
        SELECT COUNT(*) AS count FROM project_services WHERE service_key = ${service.service_key}
      `) as { count: number }[]
      project_count = Number(counts[0]?.count ?? 0)
    } catch {
      project_count = 0
    }
    rows.push({
      id: service.id,
      service_key: service.service_key,
      label: service.label,
      section: service.section,
      role: service.role,
      sort_order: service.sort_order,
      active: service.active,
      project_count,
    })
  }

  const filtered = searchTerm
    ? rows.filter(
        (row) =>
          row.label.toLowerCase().includes(searchTerm) ||
          row.service_key.toLowerCase().includes(searchTerm) ||
          row.section.toLowerCase().includes(searchTerm) ||
          row.role.toLowerCase().includes(searchTerm),
      )
    : rows

  const total = filtered.length
  const page = clampPage(requestedPage, total, pageSize)
  const offset = pageOffset(page, pageSize)
  const pageRows = pageSize === -1 ? filtered : filtered.slice(offset, offset + pageSize)
  return toPaginatedResult(pageRows, total, page, pageSize)
}

export interface DocumentTemplateRow {
  id: number
  service_key: string
  service_label: string
  label: string
  sort_order: number
  active: boolean
  project_count: number
}

export async function getDocumentTemplatesPaginated(
  params: PaginationParams = {},
): Promise<PaginatedResult<DocumentTemplateRow>> {
  const requestedPage = parsePage(params.page)
  const pageSize = parsePageSize(params.pageSize)
  const searchTerm = params.search?.trim().toLowerCase() ?? ""

  const [templates, services] = await Promise.all([
    listDocumentTemplates({ includeInactive: true }),
    listProjectServiceDefs({ includeInactive: true }),
  ])
  const serviceLabel = new Map(services.map((s) => [s.key, s.label]))

  const rows: DocumentTemplateRow[] = []
  for (const template of templates) {
    let project_count = 0
    const itemKey = `${template.service_key}::${template.label}`
    try {
      const counts = (await sql`
        SELECT COUNT(*) AS count FROM checklist_items WHERE item_key = ${itemKey}
      `) as { count: number }[]
      project_count = Number(counts[0]?.count ?? 0)
    } catch {
      project_count = 0
    }
    rows.push({
      id: template.id,
      service_key: template.service_key,
      service_label: serviceLabel.get(template.service_key) ?? template.service_key,
      label: template.label,
      sort_order: template.sort_order,
      active: template.active,
      project_count,
    })
  }

  const filtered = searchTerm
    ? rows.filter(
        (row) =>
          row.label.toLowerCase().includes(searchTerm) ||
          row.service_key.toLowerCase().includes(searchTerm) ||
          row.service_label.toLowerCase().includes(searchTerm),
      )
    : rows

  const total = filtered.length
  const page = clampPage(requestedPage, total, pageSize)
  const offset = pageOffset(page, pageSize)
  const pageRows = pageSize === -1 ? filtered : filtered.slice(offset, offset + pageSize)
  return toPaginatedResult(pageRows, total, page, pageSize)
}

// ---------------------------------------------------------------------------
// Invoices
// ---------------------------------------------------------------------------

const DEFAULT_OFFICE_PROFILE: OfficeProfile = {
  companyName: "Acmmo Architects",
  address: "",
  phone: "",
  email: "",
  website: "",
  gstNumber: "",
  logoDataUrl: null,
  termsAndConditions: DEFAULT_INVOICE_TERMS,
  tagline: "Architecture / Interiors / Construction",
  bankName: "",
  accountName: "",
  accountNumber: "",
  ifsc: "",
  upiId: "",
  upiPaymentNumber: "",
  upiPaymentApp: "",
  qrCodeDataUrl: null,
  architectName: "",
  architectDesignation: "Principal Architect",
  signatureDataUrl: null,
}

function pickString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined
}

function pickNullableString(value: unknown): string | null | undefined {
  if (value === null) return null
  if (typeof value === "string") return value.length > 0 ? value : null
  return undefined
}

function normalizeStoredOfficeProfile(value: unknown): Partial<OfficeProfile> {
  if (!value) return {}

  let raw: unknown = value
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw)
    } catch {
      return {}
    }
  }

  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {}

  const row = raw as Record<string, unknown>
  const logo = row.logoDataUrl ?? row.logo_data_url
  const qr = row.qrCodeDataUrl ?? row.qr_code_data_url
  const signature = row.signatureDataUrl ?? row.signature_data_url

  return {
    companyName: pickString(row.companyName ?? row.company_name),
    address: pickString(row.address),
    phone: pickString(row.phone),
    email: pickString(row.email),
    website: pickString(row.website),
    gstNumber: pickString(row.gstNumber ?? row.gst_number),
    logoDataUrl: typeof logo === "string" && logo.length > 0 ? logo : null,
    termsAndConditions: pickString(row.termsAndConditions ?? row.terms_and_conditions),
    tagline: pickString(row.tagline),
    bankName: pickString(row.bankName ?? row.bank_name),
    accountName: pickString(row.accountName ?? row.account_name),
    accountNumber: pickString(row.accountNumber ?? row.account_number),
    ifsc: pickString(row.ifsc),
    upiId: pickString(row.upiId ?? row.upi_id),
    upiPaymentNumber: pickString(row.upiPaymentNumber ?? row.upi_payment_number),
    upiPaymentApp: parseUpiPaymentApp(row.upiPaymentApp ?? row.upi_payment_app),
    qrCodeDataUrl: pickNullableString(qr),
    architectName: pickString(row.architectName ?? row.architect_name),
    architectDesignation: pickString(row.architectDesignation ?? row.architect_designation),
    signatureDataUrl: pickNullableString(signature),
  }
}

export async function getOfficeProfile(): Promise<OfficeProfile> {
  const rows = (await sql`
    SELECT value FROM office_settings WHERE \`key\` = 'office_profile' LIMIT 1
  `) as { value: unknown }[]
  const stored = normalizeStoredOfficeProfile(rows[0]?.value)
  if (!Object.keys(stored).length) return { ...DEFAULT_OFFICE_PROFILE }
  return { ...DEFAULT_OFFICE_PROFILE, ...stored }
}

export async function persistOfficeProfile(profile: OfficeProfile): Promise<void> {
  const { upiAppLogoDataUrl: _transientLogo, upiAppLogos: _transientLogos, ...toStore } = profile
  await sql`
    INSERT INTO office_settings (\`key\`, value, updated_at)
    VALUES ('office_profile', ${sql.json(toStore as unknown as Record<string, unknown>)}, now())
    ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = now()
  `
}

export async function updateOfficeProfileLogo(logoPath: string | null): Promise<void> {
  const profile = await getOfficeProfile()
  await persistOfficeProfile({ ...profile, logoDataUrl: logoPath })
}

function mapInvoiceRow(row: Invoice): Invoice {
  const total = Number(row.total)
  const paid = Number(row.amount_paid)
  const invoiceDate = normalizeDateField(row.invoice_date as string | Date) ?? ""
  const dueDate = normalizeDateField(row.due_date as string | Date | null)
  const status = deriveInvoiceStatus(row.status, total, paid, dueDate)
  return { ...row, invoice_date: invoiceDate, due_date: dueDate, status }
}

export async function getInvoice(id: number): Promise<InvoiceWithDetails | null> {
  const rows = (await sql`
    SELECT i.*, p.code AS project_code, p.location AS project_location, u.name AS creator_name
    FROM invoices i
    LEFT JOIN projects p ON p.id = i.project_id
    LEFT JOIN app_users u ON u.id = i.created_by
    WHERE i.id = ${id}
    LIMIT 1
  `) as Invoice[]

  const invoice = rows[0]
  if (!invoice) return null

  const lineItems = (await sql`
    SELECT * FROM invoice_line_items
    WHERE invoice_id = ${id}
    ORDER BY sort_order ASC, id ASC
  `) as InvoiceLineItem[]

  const payments = (await sql`
    SELECT ip.*, u.name AS recorder_name
    FROM invoice_payments ip
    LEFT JOIN app_users u ON u.id = ip.recorded_by
    WHERE ip.invoice_id = ${id}
    ORDER BY ip.payment_date DESC, ip.id DESC
  `) as InvoicePayment[]

  return {
    ...mapInvoiceRow(invoice),
    line_items: lineItems,
    payments: payments.map((p) => ({
      ...p,
      payment_date: normalizeDateField(p.payment_date as string | Date) ?? "",
    })),
  }
}

export type InvoiceListRow = Invoice & { project_code: string | null }

export async function getInvoicesByProject(projectId: number): Promise<InvoiceListRow[]> {
  const rows = (await sql`
    SELECT i.*, p.code AS project_code
    FROM invoices i
    LEFT JOIN projects p ON p.id = i.project_id
    WHERE i.project_id = ${projectId}
    ORDER BY i.invoice_date DESC, i.id DESC
  `) as InvoiceListRow[]
  return rows.map(mapInvoiceRow) as InvoiceListRow[]
}

export async function getInvoicesPaginated(
  params: PaginationParams & { status?: string } = {},
): Promise<PaginatedResult<InvoiceListRow>> {
  const requestedPage = parsePage(params.page)
  const pageSize = parsePageSize(params.pageSize)
  const search = buildSearchPattern(params.search)
  const statusFilter = params.status?.trim() || null

  const countRows = (await sql`
    SELECT COUNT(*) AS count
    FROM invoices i
    LEFT JOIN projects p ON p.id = i.project_id
    WHERE (${search} IS NULL OR
      i.invoice_number LIKE ${search} OR
      i.client_name LIKE ${search} OR
      i.project_name LIKE ${search} OR
      p.code LIKE ${search} OR
      i.client_email LIKE ${search} OR
      i.client_phone LIKE ${search})
    AND (${statusFilter} IS NULL OR i.status = ${statusFilter})
  `) as { count: number }[]
  const total = toSafeNumber(countRows[0]?.count)
  const page = clampPage(requestedPage, total, pageSize)
  const offset = pageOffset(page, pageSize)

  const rows =
    pageSize === -1
      ? ((await sql`
          SELECT i.*, p.code AS project_code
          FROM invoices i
          LEFT JOIN projects p ON p.id = i.project_id
          WHERE (${search} IS NULL OR
            i.invoice_number LIKE ${search} OR
            i.client_name LIKE ${search} OR
            i.project_name LIKE ${search} OR
            p.code LIKE ${search} OR
            i.client_email LIKE ${search} OR
            i.client_phone LIKE ${search})
          AND (${statusFilter} IS NULL OR i.status = ${statusFilter})
          ORDER BY i.invoice_date DESC, i.id DESC
        `) as InvoiceListRow[])
      : ((await sql`
          SELECT i.*, p.code AS project_code
          FROM invoices i
          LEFT JOIN projects p ON p.id = i.project_id
          WHERE (${search} IS NULL OR
            i.invoice_number LIKE ${search} OR
            i.client_name LIKE ${search} OR
            i.project_name LIKE ${search} OR
            p.code LIKE ${search} OR
            i.client_email LIKE ${search} OR
            i.client_phone LIKE ${search})
          AND (${statusFilter} IS NULL OR i.status = ${statusFilter})
          ORDER BY i.invoice_date DESC, i.id DESC
          LIMIT ${pageSize} OFFSET ${offset}
        `) as InvoiceListRow[])

  return toPaginatedResult(rows.map(mapInvoiceRow) as InvoiceListRow[], total, page, pageSize)
}

export async function getAllInvoicesForExport(
  params: { search?: string; status?: string } = {},
): Promise<InvoiceListRow[]> {
  const search = buildSearchPattern(params.search)
  const statusFilter = params.status?.trim() || null
  const rows = (await sql`
    SELECT i.*, p.code AS project_code
    FROM invoices i
    LEFT JOIN projects p ON p.id = i.project_id
    WHERE (${search} IS NULL OR
      i.invoice_number LIKE ${search} OR
      i.client_name LIKE ${search} OR
      i.project_name LIKE ${search} OR
      p.code LIKE ${search} OR
      i.client_email LIKE ${search} OR
      i.client_phone LIKE ${search})
    AND (${statusFilter} IS NULL OR i.status = ${statusFilter})
    ORDER BY i.invoice_date DESC, i.id DESC
  `) as InvoiceListRow[]
  return rows.map(mapInvoiceRow) as InvoiceListRow[]
}

export async function getInvoiceOverview(): Promise<{
  totalInvoices: number
  totalBilled: number
  totalCollected: number
  outstanding: number
  overdueCount: number
  paidCount: number
  partialCount: number
  unpaidCount: number
}> {
  const rows = (await sql`
    SELECT
      COUNT(*) AS total_invoices,
      COALESCE(SUM(total), 0)       AS total_billed,
      COALESCE(SUM(amount_paid), 0) AS total_collected,
      COALESCE(SUM(balance), 0)     AS outstanding,
      SUM(CASE
        WHEN status NOT IN ('Paid','Cancelled','Draft') AND due_date < CURDATE() AND balance > 0
        THEN 1 ELSE 0
      END) AS overdue_count,
      SUM(CASE WHEN status = 'Paid' THEN 1 ELSE 0 END) AS paid_count,
      SUM(CASE WHEN status IN ('Partially Paid') THEN 1 ELSE 0 END) AS partial_count,
      SUM(CASE WHEN status IN ('Unpaid','Pending','Sent','Overdue') OR (status NOT IN ('Paid','Cancelled','Draft') AND balance > 0) THEN 1 ELSE 0 END) AS unpaid_count
    FROM invoices
    WHERE status != 'Cancelled'
  `) as Record<string, number>[]
  const r = rows[0] ?? {}
  return {
    totalInvoices: toSafeNumber(r.total_invoices),
    totalBilled: toSafeNumber(r.total_billed),
    totalCollected: toSafeNumber(r.total_collected),
    outstanding: toSafeNumber(r.outstanding),
    overdueCount: toSafeNumber(r.overdue_count),
    paidCount: toSafeNumber(r.paid_count),
    partialCount: toSafeNumber(r.partial_count),
    unpaidCount: toSafeNumber(r.unpaid_count),
  }
}

export {
  getWorkflowSteps,
  getCurrentWorkflowStep,
  getProjectServices,
  getWorkflowReviews,
} from "./workflow-db"
export type { WorkflowReviewRow } from "./workflow-db"
