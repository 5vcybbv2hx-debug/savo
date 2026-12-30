/**
 * pagePermissions.js
 * Maps every page name to the permission key required to access it.
 * Used by RoleGuard to protect routes from unauthorized direct URL access.
 *
 * If a page is NOT listed here, it is considered publicly accessible to all
 * authenticated users (no guard applied).
 */
export const PAGE_PERMISSIONS = {
    // ── Dashboard ──────────────────────────────────────────────────────────────
    Dashboard:               'canViewDashboard',
    MeinTag:                 'canViewMeinTag',

    // ── Betrieb ────────────────────────────────────────────────────────────────
    GuestHub:                'canViewReservations',
    Todos:                   'canViewTodos',
    Cleaning:                'canViewCleaning',
    CleaningChecklist:       'canViewCleaning',
    Restock:                 'canViewRestock',
    Shopping:                'canViewShoppingOrders',
    QuickList:               'canViewShopping',
    Events:                  'canViewEvents',
    ExternalJobs:            'canViewEvents',

    // ── Lager ──────────────────────────────────────────────────────────────────
    Articles:                'canViewWarehouse',
    Inventory:               'canViewInventory',
    LieferscheinScanner:     'canViewWarehouse',
    Warehouse:               'canViewWarehouse',
    Wastage:                 'canViewWastage',
    Suppliers:               'canViewSuppliers',
    Storage:                 'canViewWarehouse',

    // ── Karte & Rezepte ────────────────────────────────────────────────────────
    DrinkMenu:               'canViewDrinkMenu',
    MenuReview:              'canViewDrinkMenu',
    Recipes:                 'canViewRecipes',
    PriceCalculator:         'canViewPriceCalculator',

    // ── Buchhaltung ────────────────────────────────────────────────────────────
    AccountingDashboard:     'canViewAccounting',
    AccountingCashbook:      'canViewAccountingCashbook',
    AccountingReceipts:      'canViewAccountingReceipts',
    AccountingCreditors:     'canViewAccountingCreditors',
    AccountingPayables:      'canViewAccountingCreditors',
    AccountingDebitors:      'canViewAccountingDebitors',
    AccountingExport:        'canExportAccounting',
    AccountingMonthlyClosing:'canCloseAccountingMonth',
    AccountingFixedCosts:    'canViewAccounting',
    AccountingLiabilities:   'canViewLiabilities',
    AccountingBank:          'canViewAccounting',

    // ── Team ───────────────────────────────────────────────────────────────────
    Employees:               'canViewEmployees',
    EmployeeProfile:         'canViewEmployees',
    Calendar:                'canViewShifts',
    Shifts:                  'canViewShifts',
    TeamCalendar:            'canViewTeamCalendar',
    TimeManagement:          'canViewOwnTimeEntries',
    TimeTracking:            'canViewOwnTimeEntries',
    MyShifts:                'canViewShifts',
    ShiftSwaps:              'canRequestShiftSwap',
    Permissions:             'canEditEmployeePermissions',
    PermissionsNew:          'canEditEmployeePermissions',
    // Teamsitzung: irgendeines der drei Sitzungsrechte genügt
    TeamMeeting:             'canAccessTeamMeeting',
    Stationsplan:            'canViewShifts',

    // ── Analytik ───────────────────────────────────────────────────────────────
    DailyAnalysis:           'canViewAnalytics',
    RevenueHistory:          'isManager',
    // Übersicht (Manager/Vollzeit) oder Einlöse-Ansicht (alle mit Einlöse-Recht)
    Vouchers:                ['canViewVouchers', 'canRedeemVouchers'],
    Reports:                 'canViewAnalytics',
    LazyReports:             'canViewAnalytics',
    SalesAnalysis:           'canViewAnalytics',
    LazySalesAnalysis:       'canViewAnalytics',
    ShiftAnalytics:          'canViewAnalytics',

    // ── Einstellungen ──────────────────────────────────────────────────────────
    CompanySettings:         'canEditCompanySettings',
    Documents:               'canViewSettings',
    Maintenance:             'canViewSettings',
    ModuleCenter:            'canViewSettings',
    DataQuality:             'isManager',
    Incidents:               'canReportIncident',
    DataExport:              'canViewSettings',
    Onboarding:              'canViewOnboarding',
    AuditLog:                'canViewAuditLog',

    // ── Öffnung / Schließung ───────────────────────────────────────────────────

    // ── Betriebsinternes ──────────────────────────────────────────────────────
    OperatorDashboard:       'isAdmin',
};