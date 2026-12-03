import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePermissions } from './usePermissions';
import { createPageUrl } from '@/utils';
import { allPages } from '@/components/navigation/navigationConfig';

/**
 * RoleGuard — wraps a page and redirects to the user's allowed landing page
 * if the required permission key is not granted.
 *
 * `permission` may be a single key or an array of keys (any one grants access).
 *
 * Usage:
 *   <RoleGuard permission="canViewAnalytics">
 *     <AnalyticsPage />
 *   </RoleGuard>
 *   <RoleGuard permission={['canRespondTeamMeeting', 'canSubmitMeetingTopic']}>
 *     <TeamMeeting />
 *   </RoleGuard>
 */
export default function RoleGuard({ permission, children }) {
    const permissions = usePermissions();
    const navigate = useNavigate();
    const keys = Array.isArray(permission) ? permission : [permission];
    const hasAccess = keys.some(k => !!permissions[k]);
    const accessKey = keys.map(k => (permissions[k] ? '1' : '0')).join('');

    useEffect(() => {
        if (permissions.isLoading) return;
        if (!hasAccess) {
            navigate(getAllowedLandingUrl(permissions), { replace: true });
        }
    }, [permissions.isLoading, accessKey, hasAccess]);

    if (permissions.isLoading || !hasAccess) {
        return null;
    }

    return children;
}

/**
 * Determines the best landing URL for a user based on their resolved permissions.
 */
export function getAllowedLandingUrl(permissions) {
    if (permissions.canViewDashboard) return '/';
    if (permissions.canViewMeinTag)   return createPageUrl('MeinTag');
    if (permissions.canViewShifts)    return createPageUrl('Calendar');

    for (const page of allPages) {
        if (page.permission && permissions[page.permission]) {
            return createPageUrl(page.page);
        }
    }
    return '/';
}