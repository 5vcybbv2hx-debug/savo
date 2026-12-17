import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Bell, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import NotificationRow from '@/components/notifications/NotificationRow';

/** Absolutes Ziel (z. B. https://…/MyShifts) auf einen App-Pfad kürzen. */
function toAppPath(target) {
    if (!target) return null;
    try {
        const url = new URL(target, window.location.origin);
        return `${url.pathname}${url.search}${url.hash}`;
    } catch {
        return target;
    }
}

export default function Notifications() {
    const queryClient = useQueryClient();
    const navigate = useNavigate();

    const { data: user } = useQuery({
        queryKey: ['user'],
        queryFn: () => base44.auth.me(),
        staleTime: 5 * 60_000,
    });
    const email = user?.email;

    // Serverseitig auf eigene + globale Meldungen gefiltert (wie die Glocke).
    const { data: notifications = [], isLoading } = useQuery({
        queryKey: ['notifications'],
        queryFn: async () => (await base44.functions.invoke('getMyNotifications', {}))?.data?.notifications ?? [],
        staleTime: 30_000,
    });

    const sorted = React.useMemo(
        () => [...notifications].sort((a, b) => new Date(b.created_date) - new Date(a.created_date)),
        [notifications]
    );

    const isUnread = (n) => !email || !(n.read_by || []).includes(email);
    const unread = sorted.filter(isUnread);
    const invalidate = () => queryClient.invalidateQueries({ queryKey: ['notifications'] });

    const markAll = useMutation({
        mutationFn: () => {
            if (!email || unread.length === 0) return null;
            return base44.entities.Notification.bulkUpdate(
                unread.map((n) => ({ id: n.id, read_by: [...(n.read_by || []), email] }))
            );
        },
        onSuccess: invalidate,
    });

    const handleClick = async (n) => {
        const readBy = n.read_by || [];
        if (email && !readBy.includes(email)) {
            await base44.entities.Notification.update(n.id, { read_by: [...readBy, email] });
            invalidate();
        }
        const target = toAppPath(n.url || n.data?.route);
        if (target) navigate(target);
    };

    return (
        <div className="max-w-3xl mx-auto px-4 py-4">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Benachrichtigungen</h1>
                    <p className="page-subtitle">
                        {unread.length > 0
                            ? `${unread.length} ungelesen · ${sorted.length} gesamt`
                            : `${sorted.length} Meldung${sorted.length === 1 ? '' : 'en'}`}
                    </p>
                </div>
                {unread.length > 0 && (
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => markAll.mutate()}
                        disabled={markAll.isPending}
                        className="h-9 shrink-0"
                    >
                        <Check className="w-4 h-4 mr-1.5" />
                        Alle als gelesen
                    </Button>
                )}
            </div>

            {isLoading ? (
                <div className="space-y-2">
                    {[0, 1, 2, 3].map((i) => (
                        <div key={i} className="h-[76px] rounded-xl bg-card border border-border animate-pulse" />
                    ))}
                </div>
            ) : sorted.length === 0 ? (
                <div className="empty-state">
                    <Bell className="empty-state-icon" />
                    <p className="text-sm font-medium text-foreground">Keine Benachrichtigungen</p>
                    <p className="text-[12px] max-w-xs">
                        Schicht-, Aufgaben- und Systemmeldungen erscheinen hier, sobald es etwas Neues gibt.
                    </p>
                </div>
            ) : (
                <div className="space-y-2">
                    {sorted.map((n) => (
                        <NotificationRow
                            key={n.id}
                            notification={n}
                            isUnread={isUnread(n)}
                            hasTarget={!!(n.url || n.data?.route)}
                            onClick={() => handleClick(n)}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}