/**
 * permissionsCache.js
 * Loads, caches, and exposes the resolved permission map for the current user.
 * All permission logic is delegated to roleConfig.buildPermissions — no inline checks here.
 */
import { base44 } from '@/api/base44Client';
import { buildPermissions, isManagerOrAdmin, isTerminalSession, USER_ROLES } from './roleConfig';
import { canAccessPermission } from '@/lib/permissionRegistry';

let cachedPermissions = null;
let loadingPromise    = null;

export function clearPermissionsCache() {
    cachedPermissions = null;
    loadingPromise    = null;
}

export function invalidatePermissionsCache() {
    clearPermissionsCache();
}

if (import.meta.env.DEV) {
    window.__clearPermissions = clearPermissionsCache;
}

export async function loadPermissions() {
    if (cachedPermissions) return cachedPermissions;
    if (loadingPromise)    return loadingPromise;

    loadingPromise = (async () => {
        // 1. Fetch auth user
        const user = await base44.auth.me();

        // 2. Fetch matching employee record (by email)
        const normalizedEmail = (user.email || '').toLowerCase().trim();
        const employees = await base44.entities.Employee.filter({
            email: normalizedEmail,
        });
        let employee = employees.find(e => e.is_active !== false) ?? null;

        // 3. Build context
        const ctx = {
            userRole:    user.role,
            employeeRole: employee?.role ?? null,
            isTerminal:  isTerminalSession(user),
            customPerms: employee?.permissions ?? {},
            employee:    employee ?? null,
        };

        // 4. Derive all permission flags from the matrix — no ad-hoc logic
        const permFlags = buildPermissions(ctx);

        // Teamsitzung: erreichbar, wenn irgendeines der drei Sitzungsrechte gesetzt ist
        permFlags.canAccessTeamMeeting = !!(
            permFlags.canRespondTeamMeeting ||
            permFlags.canSubmitMeetingTopic ||
            permFlags.canViewMeetingTopics
        );

        cachedPermissions = {
            // ── Identity ──────────────────────────────────────────────────
            role:          user.role,
            employeeRole:  ctx.employeeRole,
            employeeName:  employee?.name ?? user.full_name,
            employeeId:    employee?.id ?? null,
            employee:      employee ?? null,
            isLoading:     false,
            isAdmin:       user.role === USER_ROLES.ADMIN,
            isManager:     isManagerOrAdmin(user.role, ctx.employeeRole),
            isTerminal:    ctx.isTerminal,

            // ── All resolved permission flags ─────────────────────────────
            ...permFlags,

            // ── Neues Registry-System: direkter Zugriff ───────────────────
            // can('inventory_sessions', 'edit') → true/false
            can: (permKey, requiredLevel = 'view') => {
                if (user.role === USER_ROLES.ADMIN) return true;
                if (!employee) return false;
                return canAccessPermission(employee, permKey, requiredLevel);
            },
        };

        loadingPromise = null;
        return cachedPermissions;
    })();

    return loadingPromise;
}