import React from 'react';
import { Badge } from '@/components/ui/badge';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatDistanceToNow } from 'date-fns';
import { de } from 'date-fns/locale';
import { CATEGORY_LABELS, CATEGORY_COLORS } from '@/lib/notificationUtils';

const PRIORITY_BORDER = {
    kritisch: 'border-l-status-danger',
    wichtig: 'border-l-status-warn',
    info: 'border-l-primary',
};

const PRIORITY_DOT = {
    kritisch: 'bg-status-danger',
    wichtig: 'bg-status-warn',
    info: 'bg-primary',
};

const PRIORITY_BADGE = {
    kritisch: 'bg-status-danger/15 text-status-danger',
    wichtig: 'bg-status-warn/15 text-status-warn',
    info: 'bg-primary/15 text-primary',
};

export default function NotificationRow({ notification, isUnread, hasTarget, onClick }) {
    const priority = notification.priority || 'info';

    return (
        <button
            type="button"
            onClick={onClick}
            className={cn(
                'w-full text-left rounded-xl border border-border bg-card p-3 flex items-start gap-3 transition-colors active:bg-secondary/60',
                isUnread ? cn('border-l-4 bg-accent/30', PRIORITY_BORDER[priority]) : 'border-l-4 border-l-transparent'
            )}
        >
            <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                    {isUnread && <span className={cn('w-2 h-2 rounded-full shrink-0', PRIORITY_DOT[priority])} />}
                    <p className={cn('text-[13.5px] leading-snug truncate', isUnread ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground')}>
                        {notification.title}
                    </p>
                </div>
                <div className="flex items-center gap-2 mt-1.5">
                    <Badge variant="outline" className={cn('text-[11px]', CATEGORY_COLORS[notification.category])}>
                        {CATEGORY_LABELS[notification.category] || notification.category}
                    </Badge>
                    <Badge className={cn('text-[11px]', PRIORITY_BADGE[priority])}>{priority}</Badge>
                    <span className="text-[11px] text-muted-foreground ml-auto">
                        {notification.created_date
                            ? formatDistanceToNow(new Date(notification.created_date), { addSuffix: true, locale: de })
                            : ''}
                    </span>
                </div>
                {notification.message && (
                    <p className="text-[12px] text-muted-foreground mt-1.5 line-clamp-3">{notification.message}</p>
                )}
            </div>
            {hasTarget && <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 mt-1" />}
        </button>
    );
}