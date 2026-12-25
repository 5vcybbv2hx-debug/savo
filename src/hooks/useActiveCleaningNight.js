import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { currentNightDate, keepsPreviousNight } from '@/lib/cleaningSchedule';

/**
 * Der aktive Putz-Abend: Datum der laufenden Nachtschicht (05:00–05:00).
 * Bleibt beim Vortag, solange noch jemand von der Nachtschicht eingestempelt ist.
 */
export function useActiveCleaningNight() {
    const { data: openEntries = [] } = useQuery({
        // Unter ['clock-entries'] einsortiert: Ein-/Ausstempeln invalidiert den Abend mit.
        queryKey: ['clock-entries', 'open'],
        queryFn: () => base44.entities.ClockEntry.filter(
            { status: { $in: ['clocked_in', 'on_break'] } },
            '-clock_in',
            50
        ),
        staleTime: 60_000,
        refetchInterval: 120_000,
    });

    const entries = Array.isArray(openEntries) ? openEntries : (openEntries?.items || []);
    return currentNightDate(new Date(), keepsPreviousNight(entries));
}