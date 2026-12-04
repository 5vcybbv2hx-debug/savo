import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { STALE } from '@/lib/queryUtils';
import { usePermissions } from '@/components/auth/usePermissions';
import { useCurrentEmployee } from '@/hooks/useCurrentEmployee';

/**
 * Zugang zur Zuverdienst-Seite:
 * Manager immer · die in CompanyInfo.zuverdienst_employee_id eingetragene Person · sonst niemand.
 * Betrifft ausschließlich diese Seite — canViewTodos bleibt unverändert.
 */
export function useZuverdienstAccess() {
    const permissions = usePermissions();
    const { data: currentEmployee, isLoading: employeeLoading } = useCurrentEmployee();

    const { data: companyRecords, isLoading: companyLoading } = useQuery({
        queryKey: ['company-info'],
        queryFn: () => base44.entities.CompanyInfo.list(),
        staleTime: STALE.SLOW,
    });

    const companyInfo = companyRecords?.[0] || null;
    const assignedEmployeeId = companyInfo?.zuverdienst_employee_id || '';
    const isManager = !!permissions.isManager;
    const isAssigned = !!assignedEmployeeId && currentEmployee?.id === assignedEmployeeId;

    return {
        companyInfo,
        assignedEmployeeId,
        isManager,
        hasAccess: isManager || isAssigned,
        isLoading: companyLoading || employeeLoading || !!permissions.isLoading,
    };
}