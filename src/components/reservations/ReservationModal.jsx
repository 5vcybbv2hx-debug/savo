import React, { useState, useEffect, useMemo } from 'react';
import { Trash2, AlertCircle, RepeatIcon, Check, X, ChevronDown, Users } from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/mobile-select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent } from "@/components/ui/mobile-dialog";
import { MobileModalHeader, MobileModalContent, MobileModalFooter } from "@/components/modals/MobileModalWrapper";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { format, isSameDay } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { RES_KEYS } from '@/features/reservations/hooks/useReservations';
import { Switch } from "@/components/ui/switch";
import { haptics } from "@/components/utils/haptics";
import GuestCountInput from '@/components/reservations/GuestCountInput';
import { cn } from '@/lib/utils';

// Hilfsfunktion: Zeitüberschneidung ±2h
function timesOverlap(t1, t2, bufferMin = 120) {
    if (!t1 || !t2) return false;
    const [h1, m1] = t1.split(':').map(Number);
    const [h2, m2] = t2.split(':').map(Number);
    return Math.abs(h1 * 60 + m1 - (h2 * 60 + m2)) < bufferMin;
}

// Alle table_numbers einer Reservierung (unterstützt altes + neues Format)
function getReservationTables(r) {
    if (r.tables && r.tables.length > 0) return r.tables;
    if (r.table) return [r.table];
    return [];
}

export default function ReservationModal({ open, onClose, reservation, onSave, onDelete, canDelete = false, isManager = false, onNavigate, navPosition, defaultDate = '', creatorName = '' }) {
    const queryClient = useQueryClient();
    const [showMore, setShowMore] = useState(false);
    const [formData, setFormData] = useState({
        customer_name: '',
        phone: '',
        email: '',
        date: '',
        time: '20:00',
        guests: 2,
        tables: [],
        table: '',
        notes: '',
        status: 'bestätigt',
        is_recurring: false,
        recurring_pattern: 'weekly',
        recurring_end_date: ''
    });

    const { data: events = [] } = useQuery({
        queryKey: ['events'],
        queryFn: () => base44.entities.Event.list('-date', 50),
        enabled: open
    });

    const { data: allTables = [] } = useQuery({
        queryKey: ['tables'],
        queryFn: () => base44.entities.Table.list(),
        enabled: open
    });

    // Nutze Cache statt zweitem API-Call
    const allReservations = queryClient.getQueryData(RES_KEYS.active) ?? [];

    const sortedTables = useMemo(() =>
        [...allTables]
            .filter(t => t.is_active !== false)
            .sort((a, b) => String(a.table_number).localeCompare(String(b.table_number), undefined, { numeric: true })),
        [allTables]
    );

    // Zum gewählten Zeitpunkt belegte Tische (±2h)
    const takenTables = useMemo(() => {
        const taken = new Set();
        if (!formData.date) return taken;
        allReservations.forEach(r => {
            if (r.id === reservation?.id) return;
            if (r.status === 'storniert' || r.is_archived) return;
            if (r.date !== formData.date) return;
            if (!timesOverlap(r.time, formData.time)) return;
            getReservationTables(r).forEach(tn => taken.add(tn));
        });
        return taken;
    }, [allReservations, formData.date, formData.time, reservation?.id]);

    // Tischvorschlag nach Personenanzahl (freie Tische am gewählten Tag/Zeitpunkt)
    const suggestions = useMemo(() => {
        if (!formData.date) return [];
        return sortedTables
            .filter(t => (t.capacity || 0) >= (Number(formData.guests) || 1))
            .filter(t => !takenTables.has(t.table_number))
            .slice(0, 3);
    }, [sortedTables, takenTables, formData.date, formData.guests]);

    const hasEventOnDate = formData.date && events.some(e =>
        isSameDay(new Date(e.date), new Date(formData.date)) && e.status !== 'abgesagt'
    );
    const isBlocked = hasEventOnDate && !isManager;

    // Kapazitätswarnung
    const selectedTableObjs = sortedTables.filter(t => formData.tables.includes(t.table_number));
    const totalCapacity = selectedTableObjs.reduce((sum, t) => sum + (t.capacity || 0), 0);
    const capacityWarning = formData.tables.length > 0 && totalCapacity > 0 && formData.guests > totalCapacity;

    // Kollisionswarnung: Ein gewählter Tisch ist am gleichen Tag ±2h bereits belegt
    const collisionWarnings = useMemo(() => {
        if (!formData.date || !formData.time || formData.tables.length === 0) return [];
        return formData.tables.filter(tn => takenTables.has(tn));
    }, [formData.tables, takenTables]);

    // Tische nach Räumen gruppieren (Räume alphabetisch, "Ohne Raum" ans Ende)
    const roomGroups = useMemo(() => {
        const groups = new Map();
        sortedTables.forEach(t => {
            const room = (t.room || '').trim();
            if (!groups.has(room)) groups.set(room, []);
            groups.get(room).push(t);
        });
        return [...groups.entries()]
            .map(([room, tables]) => ({
                room,
                label: room || 'Ohne Raum',
                tables: [...tables].sort((a, b) => {
                    // belegte Tische nach oben, sonst nach Tischnummer
                    const busyDiff = (takenTables.has(a.table_number) ? 0 : 1) - (takenTables.has(b.table_number) ? 0 : 1);
                    if (busyDiff !== 0) return busyDiff;
                    return String(a.table_number).localeCompare(String(b.table_number), undefined, { numeric: true });
                })
            }))
            .sort((a, b) => {
                if (!a.room) return 1;
                if (!b.room) return -1;
                return a.room.localeCompare(b.room, 'de');
            });
    }, [sortedTables, takenTables]);

    useEffect(() => {
        if (reservation) {
            const tables = (reservation.tables && reservation.tables.length > 0)
                ? reservation.tables
                : reservation.table ? [reservation.table] : [];
            setFormData({
                customer_name: reservation.customer_name || '',
                phone: reservation.phone || '',
                email: reservation.email || '',
                date: reservation.date || '',
                time: reservation.time || '19:00',
                guests: reservation.guests || 2,
                tables,
                table: reservation.table || '',
                notes: reservation.notes || '',
                status: reservation.status || 'vorgemerkt',
                is_recurring: false,
                recurring_pattern: 'weekly',
                recurring_end_date: ''
            });
        } else {
            // Vorbelegung: gewählter Tag der Ansicht (sonst heute), 20:00, 2 Personen, bestätigt
            setShowMore(false);
            setFormData({
                customer_name: '',
                phone: '',
                email: '',
                date: defaultDate || format(new Date(), 'yyyy-MM-dd'),
                time: '20:00',
                guests: 2,
                tables: [],
                table: '',
                notes: '',
                status: 'bestätigt',
                is_recurring: false,
                recurring_pattern: 'weekly',
                recurring_end_date: ''
            });
        }
        // Nur bei echtem Wechsel der Reservierung / Öffnen zurücksetzen —
        // nicht bei jedem Re-Render (das hat Eingaben wie die Personenanzahl überschrieben).
    }, [reservation?.id, open, defaultDate]);

    const toggleTable = (tableNumber) => {
        setFormData(prev => {
            const already = prev.tables.includes(tableNumber);
            const newTables = already
                ? prev.tables.filter(t => t !== tableNumber)
                : [...prev.tables, tableNumber];
            // Rückwärtskompatibilität: table = erster Tisch
            return { ...prev, tables: newTables, table: newTables[0] || '' };
        });
    };

    const handleSubmit = (e, keepOpen = false) => {
        e.preventDefault();
        if (isBlocked) return;
        haptics.light();
        onSave({ ...formData }, reservation?.id, keepOpen);
        if (keepOpen) {
            setShowMore(false);
            setFormData(prev => ({
                ...prev,
                customer_name: '',
                phone: '',
                email: '',
                time: '20:00',
                guests: 2,
                tables: [],
                table: '',
                notes: '',
                status: 'bestätigt',
                is_recurring: false,
                recurring_pattern: 'weekly',
                recurring_end_date: ''
            }));
        }
    };

    return (
        <Dialog open={open} onOpenChange={onClose}>
            <DialogContent>
                <MobileModalHeader onClose={onClose} onNavigate={reservation?.id ? onNavigate : undefined} navPosition={navPosition}>
                    {reservation ? 'Reservierung bearbeiten' : 'Neue Reservierung'}
                </MobileModalHeader>

                <MobileModalContent>
                <form onSubmit={handleSubmit} className="space-y-4">
                    {hasEventOnDate && isBlocked && (
                        <Alert className="bg-status-danger/10 border-status-danger/30">
                            <AlertCircle className="w-4 h-4 text-status-danger" />
                            <AlertDescription className="text-status-danger">
                                An diesem Tag findet ein Event statt. Reservierungen sind für Gäste gesperrt.
                            </AlertDescription>
                        </Alert>
                    )}
                    {hasEventOnDate && isManager && (
                        <Alert className="bg-status-warn/10 border-status-warn/30">
                            <AlertCircle className="w-4 h-4 text-status-warn" />
                            <AlertDescription className="text-status-warn">
                                Reservierungen sind für Gäste gesperrt. Als Manager kannst du trotzdem manuell eintragen.
                            </AlertDescription>
                        </Alert>
                    )}

                    <div className="space-y-2">
                        <Label>Name *</Label>
                        <Input
                            value={formData.customer_name}
                            onChange={(e) => setFormData({ ...formData, customer_name: e.target.value })}
                            placeholder="Name des Gastes"
                            required
                            disabled={isBlocked}
                        />
                    </div>

                    {reservation && (
                        <p className="text-xs text-muted-foreground">
                            eingetragen von {creatorName || reservation.created_by_name || '—'}
                        </p>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-2">
                            <Label>Datum</Label>
                            <Input
                                type="date"
                                value={formData.date}
                                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label>Uhrzeit (bis 21:00)</Label>
                            <Input
                                type="time"
                                max="21:00"
                                value={formData.time}
                                onChange={(e) => setFormData({ ...formData, time: e.target.value })}
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="reservation-guests">Personen</Label>
                        <GuestCountInput
                            id="reservation-guests"
                            value={formData.guests}
                            onChange={(guests) => setFormData(prev => ({ ...prev, guests }))}
                            disabled={isBlocked}
                        />
                    </div>

                    {/* Kapazitätswarnung */}
                    {capacityWarning && (
                        <Alert className="bg-status-warn/10 border-status-warn/30">
                            <AlertCircle className="w-4 h-4 text-status-warn" />
                            <AlertDescription className="text-status-warn">
                                ⚠️ Gästeanzahl übersteigt Tischkapazität ({totalCapacity} Plätze)
                            </AlertDescription>
                        </Alert>
                    )}

                    {/* Kollisionswarnung */}
                    {collisionWarnings.length > 0 && (
                        <Alert className="bg-status-warn/10 border-status-warn/30">
                            <AlertCircle className="w-4 h-4 text-status-warn" />
                            <AlertDescription className="text-status-warn">
                                ⚠️ Tisch {collisionWarnings.join(', ')} ist um diese Zeit bereits belegt (±2h)
                            </AlertDescription>
                        </Alert>
                    )}

                    {/* Multi-Select Tische */}
                    <div className="space-y-2">
                        <Label>Tisch</Label>

                        {/* Zusammenfassung der Auswahl */}
                        <p className={cn(
                            'text-[13.5px] leading-snug',
                            capacityWarning
                                ? 'font-medium text-status-warn'
                                : formData.tables.length > 0 ? 'text-foreground' : 'text-muted-foreground'
                        )}>
                            {formData.tables.length > 0
                                ? `Ausgewählt: ${formData.tables
                                    .map(tn => sortedTables.find(t => t.table_number === tn))
                                    .filter(Boolean)
                                    .map(t => t.name || t.table_number)
                                    .join(', ')}${totalCapacity > 0 ? ` · ${totalCapacity} Plätze` : ''}`
                                : 'Noch kein Tisch gewählt'}
                        </p>

                        {formData.tables.length > 0 && (
                            <button
                                type="button"
                                onClick={() => setFormData(prev => ({ ...prev, tables: [], table: '' }))}
                                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground min-h-[40px]"
                            >
                                <X className="w-3 h-3" /> Alle abwählen
                            </button>
                        )}

                        {/* Vorschlag nach Personenanzahl */}
                        {suggestions.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs text-muted-foreground flex items-center gap-1">
                                    <Users className="w-3 h-3" />Vorschlag für {formData.guests} Pers.:
                                </span>
                                {suggestions.map(t => (
                                    <button
                                        key={t.id}
                                        type="button"
                                        onClick={() => toggleTable(t.table_number)}
                                        className={cn(
                                            'px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors min-h-[32px]',
                                            formData.tables.includes(t.table_number)
                                                ? 'bg-primary/20 border-primary/60 text-primary'
                                                : 'bg-secondary/40 border-border text-foreground hover:border-foreground/40'
                                        )}
                                    >
                                        {t.name || t.table_number}{t.capacity ? ` · ${t.capacity} Pl.` : ''}
                                    </button>
                                ))}
                            </div>
                        )}

                        <div className="space-y-3 rounded-2xl border border-border bg-card p-3 max-h-[24rem] overflow-y-auto">
                            {roomGroups.map(group => (
                                <div key={group.room || 'ohne-raum'} className="space-y-2">
                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{group.label}</p>
                                    <div className="grid grid-cols-4 gap-2">
                                        {group.tables.map(t => {
                                            const isSelected = formData.tables.includes(t.table_number);
                                            const isTaken = takenTables.has(t.table_number);
                                            return (
                                                <button
                                                    key={t.id}
                                                    type="button"
                                                    onClick={() => toggleTable(t.table_number)}
                                                    title={t.name || undefined}
                                                    className={cn(
                                                        'relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-2 text-[13.5px] font-medium leading-none transition-colors',
                                                        isSelected
                                                            ? 'bg-primary border-primary text-primary-foreground'
                                                            : isTaken
                                                                ? 'bg-card border-status-warn/70 text-foreground hover:border-status-warn'
                                                                : 'bg-secondary/40 border-border text-muted-foreground hover:text-foreground hover:border-foreground/40'
                                                    )}
                                                >
                                                    {isTaken && (
                                                        <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-status-warn" />
                                                    )}
                                                    <span className="flex items-center gap-1">
                                                        {isSelected && <Check className="h-3 w-3" />}
                                                        {t.table_number}
                                                    </span>
                                                    {t.capacity ? (
                                                        <span className={cn('text-[10px]', isSelected ? 'opacity-80' : 'opacity-60')}>
                                                            {t.capacity} Pl.
                                                        </span>
                                                    ) : null}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            ))}
                        </div>

                    </div>

                    {/* Weitere Angaben — eingeklappt */}
                    <div className="rounded-xl border border-border overflow-hidden">
                        <button
                            type="button"
                            onClick={() => setShowMore(v => !v)}
                            className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-foreground hover:bg-accent/40 transition-colors"
                        >
                            Weitere Angaben
                            <ChevronDown className={cn('w-4 h-4 transition-transform', showMore && 'rotate-180')} />
                        </button>

                        {showMore && (
                            <div className="px-4 pb-4 pt-3 space-y-4 border-t border-border">
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-2">
                                        <Label>Telefon</Label>
                                        <Input
                                            type="tel"
                                            value={formData.phone}
                                            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                                            placeholder="+49..."
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label>E-Mail</Label>
                                        <Input
                                            type="email"
                                            value={formData.email}
                                            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                            placeholder="email@..."
                                        />
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label>Status</Label>
                                    <Select value={formData.status} onValueChange={(v) => setFormData({ ...formData, status: v })}>
                                        <SelectTrigger>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="vorgemerkt">Vorgemerkt</SelectItem>
                                            <SelectItem value="bestätigt">Bestätigt</SelectItem>
                                            <SelectItem value="storniert">Storniert</SelectItem>
                                            <SelectItem value="no-show">No-Show</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-2">
                                    <Label>Notizen</Label>
                                    <Textarea
                                        value={formData.notes}
                                        onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                                        placeholder="Besondere Wünsche..."
                                        rows={2}
                                    />
                                </div>

                    {!reservation && (
                        <div className="space-y-3 p-4 bg-secondary/40 rounded-lg border border-border">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <RepeatIcon className="w-4 h-4 text-muted-foreground" />
                                    <Label htmlFor="recurring" className="cursor-pointer">Wiederkehrend (z.B. Stammtisch)</Label>
                                </div>
                                <Switch
                                    id="recurring"
                                    checked={formData.is_recurring}
                                    onCheckedChange={(checked) => setFormData({ ...formData, is_recurring: checked })}
                                />
                            </div>

                            {formData.is_recurring && (
                                <div className="space-y-3 mt-3 pl-6">
                                    <div className="space-y-2">
                                        <Label>Wiederholung</Label>
                                        <Select
                                            value={formData.recurring_pattern}
                                            onValueChange={(v) => setFormData({ ...formData, recurring_pattern: v })}
                                        >
                                            <SelectTrigger>
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="weekly">Wöchentlich</SelectItem>
                                                <SelectItem value="biweekly">Alle 2 Wochen</SelectItem>
                                                <SelectItem value="monthly">Monatlich</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Endet am (optional)</Label>
                                        <Input
                                            type="date"
                                            value={formData.recurring_end_date}
                                            onChange={(e) => setFormData({ ...formData, recurring_end_date: e.target.value })}
                                            min={formData.date}
                                        />
                                        <p className="text-xs text-muted-foreground">Leer lassen für 6 Monate</p>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                            </div>
                        )}
                    </div>

                </form>
                </MobileModalContent>

                <MobileModalFooter>
                    {reservation && canDelete && (
                        <Button
                            type="button"
                            variant="outline"
                            className="text-status-danger hover:text-status-danger"
                            onClick={() => {
                                haptics.light();
                                onDelete(reservation.id);
                            }}
                        >
                            <Trash2 className="w-4 h-4 mr-2" />
                            Löschen
                        </Button>
                    )}
                    <div className="flex gap-2">
                        <Button type="button" variant="outline" onClick={onClose} className="h-11 px-3">
                            Abbrechen
                        </Button>
                        {!reservation && (
                            <Button
                                type="button"
                                variant="outline"
                                className="h-11 px-3 flex-1"
                                disabled={isBlocked}
                                onClick={(e) => handleSubmit(e, true)}
                            >
                                Speichern und neu
                            </Button>
                        )}
                        <Button
                            type="submit"
                            className="h-11 px-4 flex-1 bg-status-warn/70 hover:bg-status-warn/70"
                            disabled={isBlocked}
                            onClick={handleSubmit}
                        >
                            Speichern
                        </Button>
                    </div>
                </MobileModalFooter>
            </DialogContent>
        </Dialog>
    );
}