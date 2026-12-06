import { format } from 'date-fns';

/**
 * Geschäftstag der Bar: 05:00 bis 05:00.
 * Ein Rundgang um 02:20 gehört damit noch zum Vortag — genau wie die Schicht.
 */
export const BUSINESS_DAY_START_HOUR = 5;

export function getBusinessDay(now = new Date()) {
    const d = new Date(now);
    if (d.getHours() < BUSINESS_DAY_START_HOUR) d.setDate(d.getDate() - 1);
    return format(d, 'yyyy-MM-dd');
}