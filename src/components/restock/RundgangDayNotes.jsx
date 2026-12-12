import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

/**
 * Bemerkungen eines Rundgang-Tages — je Fach die gezählte Menge und die kurze
 * Bemerkung darunter. Wird im Tagesprotokoll aufgeklappt (Abfrage nur bei Bedarf).
 *
 * notes: { [assignmentId]: 'Bemerkung' } aus dem Protokoll der Session.
 */
export default function RundgangDayNotes({ date, notes = {} }) {
    const assignmentIds = Object.keys(notes || {});

    const { data: items = [], isLoading } = useQuery({
        queryKey: ['rundgang-notes', date],
        queryFn: async () => {
            const res = await base44.entities.RestockItem.filter({ date }, '-created_date', 300);
            return Array.isArray(res) ? res : (res?.items || []);
        },
        enabled: assignmentIds.length > 0,
    });

    if (assignmentIds.length === 0) {
        return <p className="text-[11px] text-muted-foreground/60 py-1">Keine Bemerkungen an diesem Tag.</p>;
    }
    if (isLoading) {
        return <p className="text-[11px] text-muted-foreground py-1">Lade Bemerkungen…</p>;
    }

    return (
        <div className="space-y-1.5">
            {assignmentIds.map(id => {
                // Neuester Zähl-Eintrag dieses Fachs am Tag → Menge unter dem Namen
                const item = items.find(r => r.assignment_id === id);
                return (
                    <div key={id} className="rounded-xl bg-surface px-2.5 py-1.5">
                        <p className="text-[13.5px] font-medium text-foreground leading-snug">
                            {item?.article_name || 'Fach'}
                            {item?.quantity != null && (
                                <span className="font-normal text-muted-foreground"> · IST {item.quantity}</span>
                            )}
                        </p>
                        <p className="text-[12px] text-primary leading-snug break-words">{notes[id]}</p>
                    </div>
                );
            })}
        </div>
    );
}