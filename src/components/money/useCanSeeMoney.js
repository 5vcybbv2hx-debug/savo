import { usePermissions } from '@/components/auth/usePermissions';

/**
 * Darf dieser Nutzer überhaupt Geldbeträge sehen?
 * Nur dann ist der Inkognito-Schalter sichtbar.
 */
export function useCanSeeMoney() {
    const p = usePermissions();
    if (p.isLoading) return false;
    return Boolean(
        p.isAdmin ||
        p.isManager ||
        p.canViewAccounting ||
        p.canViewAccountingCashbook ||
        p.canViewAccountingReceipts ||
        p.canViewAnalytics ||
        p.canViewMinijob
    );
}