import { PERMISSION_REGISTRY } from '@/lib/permissionRegistry';
import { ACTION_PERMISSION_KEYS, PERMISSION_MATRIX } from '@/components/auth/roleConfig';

const ACTION_SET = new Set(ACTION_PERMISSION_KEYS);

// ── Eingebaute Rollen-Vorlagen (BUILTIN_ROLE_PRESETS) ────────────────────────
// Fest im Code: alle Rechte-Keys auf false, danach die freigegebenen auf true.
// Gilt nur, solange RolePreset keine Datensätze liefert.
const ALL_PERMISSION_KEYS = Object.keys(PERMISSION_MATRIX);

function buildPresetPermissions(granted = []) {
  const perms = {};
  ALL_PERMISSION_KEYS.forEach(k => { perms[k] = false; });
  granted.forEach(k => { perms[k] = true; });
  return perms;
}

const AUSHILFE_KEYS = [
  'canViewDashboard', 'canViewShifts', 'canEditTimeEntries', 'canViewOwnTimeEntries',
  'canViewDrinkMenu', 'canViewRecipes', 'canViewReservations', 'canEditReservations',
  'canViewTodos', 'canEditTodos', 'canViewCleaning', 'canEditCleaning',
  'canViewRestock', 'canEditRestock', 'canViewShopping', 'canEditShopping',
  'canViewEmployees', 'canViewWarehouse', 'canViewTeamMeeting', 'canRespondTeamMeeting',
  'canSubmitMeetingTopic', 'canViewOnboarding', 'canRedeemVouchers', 'canReportIncident',
  'canNoteToBoss',
];

const VOLLZEIT_KEYS = [
  ...AUSHILFE_KEYS,
  'canViewWastage', 'canViewInventory', 'canEditInventory', 'canViewSuppliers',
  'canViewShoppingOrders', 'canEditShoppingOrders',
];

const MANAGER_KEYS = [
  ...VOLLZEIT_KEYS,
  'canEditShifts', 'canClockOutOthers', 'canEditEmployees', 'canEditRecipes',
  'canRefundVouchers', 'canViewAnalytics', 'canViewMeetingTopics',
];

export const BUILTIN_ROLE_PRESETS = [
  {
    display_name: 'Aushilfe',
    description: 'Basis: sehen, stempeln, abhaken, Gutschein einlösen, Vorfall, Notiz, Teamsitzung, Rundgang',
    sort_order: 1,
    is_system: true,
    permissions: buildPresetPermissions(AUSHILFE_KEYS),
  },
  {
    display_name: 'Vollzeit',
    description: 'Aushilfe plus Schwund, Inventur, Lieferanten, Lieferschein',
    sort_order: 2,
    is_system: true,
    permissions: buildPresetPermissions(VOLLZEIT_KEYS),
  },
  {
    display_name: 'Manager',
    description: 'Vollzeit plus Schichten, Zeiten, Mitarbeiter, Erstattung, Auswertung',
    sort_order: 3,
    is_system: true,
    permissions: buildPresetPermissions(MANAGER_KEYS),
  },
];

// Rechte einer Vorlage auf das Level-Format der Toggles bringen:
// true → 'edit', false/leer → kein Recht, 'view'/'edit' bleiben erhalten.
// Einzelaktionen (canRedeemVouchers …) bleiben als true erhalten.
export function normalizePresetPermissions(raw = {}) {
  const out = {};
  Object.entries(raw || {}).forEach(([key, value]) => {
    if (ACTION_SET.has(key)) {
      if (value === true || value === 'view' || value === 'edit') out[key] = true;
      return;
    }
    if (value === true) out[key] = 'edit';
    else if (value === 'view' || value === 'edit') out[key] = value;
  });
  return out;
}

// Anzahl aktiver Rechte einer Vorlage
export function countActivePermissions(raw = {}) {
  return Object.keys(normalizePresetPermissions(raw)).length;
}

// Seiten der Registry nach Kategorie gruppiert (wie in der Mitarbeiter-Maske)
export function permissionCategories() {
  const cats = {};
  Object.values(PERMISSION_REGISTRY).forEach(page => {
    const cat = page.category || 'Sonstige';
    if (!cats[cat]) cats[cat] = [];
    cats[cat].push(page);
  });
  return cats;
}

// Alle Permission-Keys einer Kategorie
export function categoryKeys(pages = []) {
  return pages.flatMap(p => Object.values(p.sections || {}).map(s => s.key));
}