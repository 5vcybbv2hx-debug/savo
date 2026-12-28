import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { STALE } from '@/lib/queryUtils';
import { format } from 'date-fns';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { usePermissions } from '@/components/auth/usePermissions';
import {
    Layers, CheckCircle2, Package, X, ChevronRight, ChevronDown, Camera
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { stockUnit } from '@/lib/units';
import RegelGrid from '@/components/storage/RegelGrid';
import PhotoCountSheet from '@/components/warehouse/PhotoCountSheet';
import RundgangProtocol from '@/components/restock/RundgangProtocol';
import PhotoCountAccuracy from '@/components/warehouse/PhotoCountAccuracy';
import VarietyOrderChecklist from '@/components/warehouse/VarietyOrderChecklist';
import BaselineStatusCard from '@/components/warehouse/BaselineStatusCard';
import RundgangCompleteButton from '@/components/restock/RundgangCompleteButton';
import { useRundgangSession } from '@/hooks/useRundgangSession';
import { useFrictionFlow } from '@/lib/frictionLog';

const FURNITURE_ICONS = {
    'Kühlschrank': '🧊',
    'Tiefkühlschrank': '❄️',
    'Regal': '📦',
    'Schrank': '🗄️',
    'Schubladenbox': '🗃️',
    'Tisch': '🍽️',
    'Kiste': '📫',
    'Sonstiges': '📌',
};

/**
 * Kein Kassenanbindung → current_stock nie verlässlich.
 * Workflow: Mitarbeiter schaut ins Fach → tippt IST-Menge ein → App berechnet Bedarf.
 * Sicherheitsregel: IST darf nie > min_stock (Soll) sein.
 */

export default function RundgangMode({ restockItems, articles, createMutation, updateMutation, showToast }) {
    const today = format(new Date(), 'yyyy-MM-dd');
    const qc = useQueryClient();

    // ── Queries ────────────────────────────────────────────────────────────────
    const { data: areas = [], isLoading: areasLoading } = useQuery({
        queryKey: ['st-areas'],
        queryFn: async () => {
            const data = await base44.entities.Area.list('sort_order', 100);
            return data.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || (a.name || '').localeCompare(b.name || ''));
        },
        staleTime: STALE.SLOW,
    });

    const { data: furniture = [], isLoading: furnitureLoading } = useQuery({
        queryKey: ['st-furniture'],
        queryFn: () => base44.entities.Furniture.list('sort_order', 500),
        staleTime: STALE.SLOW,
    });

    const { data: slots = [], isLoading: slotsLoading } = useQuery({
        queryKey: ['slots'],
        queryFn: () => base44.entities.StorageSlot.list('sort_order', 1000),
        staleTime: STALE.MEDIUM,
    });

    const { data: assignments = [], isLoading: assignmentsLoading } = useQuery({
        queryKey: ['assignments'],
        queryFn: () => base44.entities.StorageAssignment.filter({ is_active: true }, 'article_name', 1000),
        staleTime: STALE.MEDIUM,
    });

    const isInitialLoading = areasLoading || furnitureLoading || slotsLoading || assignmentsLoading;

    // ── IST-Popup State ────────────────────────────────────────────────────────
    const [istPopover, setIstPopover] = useState(null); // { slot, assignments }
    const [istValues, setIstValues] = useState({});     // { [assignmentId]: number }
    const [restockedValues, setRestockedValues] = useState({}); // { [assignmentId]: number|string } — tatsächlich aus Keller aufgefüllt
    const [noteValue, setNoteValue] = useState('');     // optionale Bemerkung zum Fach (gilt für alle Artikel des Fachs)
    const [isSaving, setIsSaving] = useState(false);
    const [photoCountOpen, setPhotoCountOpen] = useState(false);

    // ── Bereiche aufklappbar ───────────────────────────────────────────────────
    const [expandedAreas, setExpandedAreas] = useState({});

    // ── Abschluss-Sheet ────────────────────────────────────────────────────────
    const [showCompletionSummary, setShowCompletionSummary] = useState(false);
    const completionShownRef = useRef(false);

    // ── Gefilterte Daten ───────────────────────────────────────────────────────
    const restockAreas = useMemo(() =>
        areas.filter(a => a.is_active !== false && a.restock_enabled !== false),
        [areas]
    );
    const restockFurniture = useMemo(() =>
        furniture.filter(f => f.is_active !== false && f.restock_enabled !== false),
        [furniture]
    );
    const restockSlots = useMemo(() =>
        slots.filter(s => s.is_active !== false && s.restock_enabled !== false),
        [slots]
    );

    const furnitureByArea = useMemo(() => {
        const map = {};
        restockFurniture.forEach(f => {
            if (!map[f.area_id]) map[f.area_id] = [];
            map[f.area_id].push(f);
        });
        Object.values(map).forEach(arr =>
            arr.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
        );
        return map;
    }, [restockFurniture]);

    const slotsByFurniture = useMemo(() => {
        const map = {};
        restockSlots.forEach(s => {
            if (!map[s.furniture_id]) map[s.furniture_id] = [];
            map[s.furniture_id].push(s);
        });
        Object.values(map).forEach(arr =>
            // Rundgang-Reihenfolge (Vorgabe Pierre): erst eine Spalte von oben
            // nach unten, dann ein Fach weiter nach rechts.
            arr.sort((a, b) =>
                // Fächer ohne Rasterkoordinaten kommen ans Ende, nicht nach vorn.
                ((a.grid_col ?? 999) - (b.grid_col ?? 999)) ||
                ((a.grid_row ?? 999) - (b.grid_row ?? 999)) ||
                ((a.sort_order ?? 0) - (b.sort_order ?? 0)) ||
                (a.name || '').localeCompare(b.name || '')
            )
        );
        return map;
    }, [restockSlots]);

    const assignmentsBySlot = useMemo(() => {
        const map = {};
        assignments.forEach(a => {
            if (!map[a.storage_slot_id]) map[a.storage_slot_id] = [];
            map[a.storage_slot_id].push(a);
        });
        return map;
    }, [assignments]);

    // ── Live-Bestandsabgleich (identisch zur bestehenden Logik) ───────────────
    // IST-Erfassung: Theke auf IST-Wert setzen (Realität) + current_stock für Verbrauch reduzieren.
    // Keller → Theke Umbuchung erfolgt ERST beim Abhaken im Keller-Tab (physische Bestätigung).
    const syncStockOnRestock = async (assignment, article, istValue, previousQty) => {
        const consumed = (parseFloat(previousQty) || 0) - (parseFloat(istValue) || 0);
        // 1. Theke = IST (Realität — nicht schon auf Soll auffüllen)
        try {
            await base44.entities.StorageAssignment.update(assignment.id, { quantity: Math.max(0, istValue) });
        } catch {}
        // 2. current_stock -= Verbrauch (wurden verkauft)
        if (article?.current_stock != null && consumed > 0) {
            const newTotal = Math.max(0, (parseFloat(article.current_stock) || 0) - consumed);
            try { await base44.entities.Article.update(article.id, { current_stock: newTotal }); } catch {}
        }
        qc.invalidateQueries({ queryKey: ['articles'] });
        qc.invalidateQueries({ queryKey: ['assignments'] });
        qc.invalidateQueries({ queryKey: ['inv-assignments'] });
    };

    // ── Fach-Tap → IST-Popup öffnen ────────────────────────────────────────────
    const handleSlotTap = (slot, slotAssignments) => {
        setIstPopover({ slot, assignments: slotAssignments });
        const vals = {};
        const rvals = {};
        slotAssignments.forEach(a => {
            // Vorausfüllen: IST aus letztem Rundgang-Item von heute, sonst assignment.quantity
            const todayItem = restockItems.find(r => r.assignment_id === a.id && r.date === today);
            vals[a.id] = todayItem ? todayItem.quantity : (a.quantity ?? 0);
            rvals[a.id] = todayItem?.quantity_from_storage != null ? todayItem.quantity_from_storage : '';
        });
        setIstValues(vals);
        setRestockedValues(rvals);
        setNoteValue(getSlotNote(slotAssignments));
    };

    // ── Flache Slot-Liste (für "Weiter zum nächsten Fach") ─────────────────────
    const flatSlots = useMemo(() => {
        const list = [];
        restockAreas.forEach(area => {
            (furnitureByArea[area.id] || []).forEach(fur => {
                (slotsByFurniture[fur.id] || [])
                    .filter(s => (assignmentsBySlot[s.id] || []).length > 0)
                    .slice()
                    // Innerhalb eines Möbelstücks spaltenweise: eine Spalte von oben
                    // nach unten, dann ein Fach weiter nach rechts.
                    .sort((a, b) =>
                        ((a.grid_col ?? 999) - (b.grid_col ?? 999)) ||
                        ((a.grid_row ?? 999) - (b.grid_row ?? 999)) ||
                        ((a.sort_order ?? 0) - (b.sort_order ?? 0)) ||
                        (a.name || '').localeCompare(b.name || '')
                    )
                    .forEach(slot => list.push(slot));
            });
        });
        return list;
    }, [restockAreas, furnitureByArea, slotsByFurniture, assignmentsBySlot]);

    // ── Rundgang-Protokoll (rein additiv) ──────────────────────────────────────
    const { session, roundNumber, lastCompletedRound, recordSlotChange, completeSession, saveSlotNotes } = useRundgangSession(flatSlots.length);

    // ── Bemerkungen des Tages (je Fach, aus dem Protokoll der Session) ─────────
    const sessionNotes = useMemo(() => {
        try { return session?.notes ? JSON.parse(session.notes) : {}; } catch { return {}; }
    }, [session?.notes]);

    // Vorhandene Bemerkung eines Fachs (falls schon eine erfasst wurde)
    const getSlotNote = (slotAssignments = []) =>
        slotAssignments.map(a => sessionNotes[a.id]).find(Boolean) || '';

    // Fächer mit Bemerkung von heute (für den Punkt in der Rundgang-Übersicht)
    const notedSlotIds = useMemo(() => {
        const ids = new Set();
        Object.keys(sessionNotes).forEach(assignmentId => {
            const slotId = assignments.find(a => a.id === assignmentId)?.storage_slot_id;
            if (slotId) ids.add(slotId);
        });
        return ids;
    }, [sessionNotes, assignments]);

    // Reibungs-Log: nur der Keller-Rundgang (Warehouse?tab=keller&modus=rundgang)
    const isKellerRundgang = typeof window !== 'undefined' && window.location.pathname.startsWith('/Warehouse');
    const rundgangFlow = useFrictionFlow('rundgang', { enabled: isKellerRundgang });

    // ── Fortschritts-Logik ─────────────────────────────────────────────────────
    // Erledigt zählt nur, was in der LAUFENDEN Runde erfasst wurde. Maßgeblich ist
    // der Startzeitpunkt der offenen Sitzung: ein RestockItem gehört zu dieser Runde,
    // wenn es danach angelegt wurde — oder wenn sein Fach in dieser Runde neu erfasst
    // wurde (zweite Runde aktualisiert das Item der ersten). Positionen aus früheren
    // Runden desselben Tages setzen den Fortschritt nicht mehr auf grün.
    const roundStart = session?.started_at ? new Date(session.started_at).getTime() : null;
    const countedThisRound = useMemo(() => new Set(session?.counted_slots || []), [session?.counted_slots]);

    const roundItems = useMemo(() => {
        if (!roundStart) return [];
        return restockItems.filter(item => {
            const created = item.created_date ? new Date(item.created_date).getTime() : 0;
            if (created >= roundStart) return true;
            // Ein schon vorhandenes Item zählt mit, wenn sein Fach in dieser Runde
            // neu erfasst wurde (zweite Runde aktualisiert das Item von vorher).
            return item.storage_slot_id ? countedThisRound.has(item.storage_slot_id) : false;
        });
    }, [restockItems, roundStart, countedThisRound]);

    const roundItemsByAssignment = useMemo(() => {
        const map = {};
        roundItems.forEach(item => {
            if (!item.assignment_id) return;
            if (!map[item.assignment_id]) map[item.assignment_id] = [];
            map[item.assignment_id].push(item);
        });
        return map;
    }, [roundItems]);

    // Ein Fach gilt als erledigt, wenn für ALLE Assignments ein Item dieser Runde existiert.
    const isSlotDone = useCallback((slotId) => {
        const slotAssignments = assignmentsBySlot[slotId] || [];
        if (!slotAssignments.length) return false;
        return slotAssignments.every(a => (roundItemsByAssignment[a.id] || []).length > 0);
    }, [assignmentsBySlot, roundItemsByAssignment]);

    const overallProgress = useMemo(() => {
        let total = 0, done = 0;
        restockAreas.forEach(area => {
            (furnitureByArea[area.id] || []).forEach(fur => {
                (slotsByFurniture[fur.id] || [])
                    .filter(s => (assignmentsBySlot[s.id] || []).length > 0)
                    .forEach(slot => {
                        total++;
                        if (isSlotDone(slot.id)) done++;
                    });
            });
        });
        return { total, done };
    }, [restockAreas, furnitureByArea, slotsByFurniture, assignmentsBySlot, isSlotDone]);

    const handleCompleteRundgang = async () => {
        rundgangFlow.click();
        await completeSession();
        rundgangFlow.finish('done');
        showToast('Rundgang abgeschlossen ✓', 'success');
    };

    const allDone = overallProgress.done >= overallProgress.total && overallProgress.total > 0;

    // ── Automatischer Abschluss: genau einmal pro Tag, sobald alles gezählt ist ─
    // Der Ref verhindert eine Schleife, wenn die Query nach dem Schreiben neu lädt.
    const autoCompletedRef = useRef(false);
    // Neue Runde → automatischer Abschluss darf wieder greifen
    useEffect(() => { autoCompletedRef.current = false; }, [session?.id]);
    useEffect(() => {
        if (!allDone || !session || session.is_completed === true || autoCompletedRef.current) return;
        autoCompletedRef.current = true;
        completeSession()
            .then(() => { rundgangFlow.finish('done'); showToast('Rundgang abgeschlossen ✓', 'success'); })
            .catch(() => { autoCompletedRef.current = false; });
    }, [allDone, session?.id, session?.is_completed]);

    // ── IST speichern: RestockItem erstellen/updaten + Stock sync ──────────────
    const handleSaveIst = async (advanceToNext = false) => {
        if (!istPopover || isSaving) return;
        setIsSaving(true);

        // Bemerkung gilt für das Fach und den Tag — wird an jede Zählung des Fachs geschrieben.
        const note = noteValue.trim();

        const { slot, assignments: popAssignments } = istPopover;
        const user = await base44.auth.me();
        const userName = user?.full_name || user?.email || 'Unbekannt';

        let anyRestock = false;

        for (const a of popAssignments) {
            let ist = parseFloat(istValues[a.id]);
            if (isNaN(ist) || ist < 0) ist = 0;
            // Sicherheitsdeckel: IST nie > Soll
            if (a.min_stock != null && ist > a.min_stock) ist = a.min_stock;

            const needed = a.min_stock != null ? Math.max(0, a.min_stock - ist) : null;

            // Nur wenn tatsächlich Bedarf besteht ODER manuell was eingetragen wurde
            const article = articles.find(art => art.id === a.article_id);

            const existingItem = restockItems.find(r =>
                r.assignment_id === a.id && r.date === today
            );
            const previousQty = existingItem?.quantity ?? 0;
            const delta = ist - (a.quantity ?? 0); // Differenz zum gespeicherten Fach-Bestand

            const restocked = parseFloat(restockedValues[a.id]);
            const restockedQty = !isNaN(restocked) && restocked > 0 ? restocked : null;

            if (existingItem) {
                updateMutation.mutate({
                    id: existingItem.id,
                    data: {
                        ...existingItem,
                        quantity: ist,
                        needed_quantity: needed,
                        quantity_from_storage: restockedQty,
                        // Kein Bedarf mehr → Posten abschließen statt offen mit Bedarf 0 zu lassen
                        is_completed: needed === 0,
                        stock_reduced: true, // current_stock wurde bereits beim IST-Eintrag reduziert
                    },
                });
            } else if (needed > 0) {
                // Kein Bedarf → kein Posten anlegen (sonst entstehen Datensätze mit Bedarf 0)
                createMutation.mutate({
                    article_id: a.article_id,
                    article_name: a.article_name,
                    article_image_url: null,
                    storage_slot_id: slot.id,
                    slot_name: slot.name || slot.full_name,
                    assignment_id: a.id,
                    quantity: ist,
                    needed_quantity: needed,
                    quantity_from_storage: restockedQty,
                    area_id: slot.area_id || null,
                    restocked_by: userName,
                    date: today,
                    time: format(new Date(), 'HH:mm'),
                    is_completed: false,
                    stock_reduced: true, // current_stock wurde bereits beim IST-Eintrag reduziert
                });
                anyRestock = true;
            }

            // Stock sync — Theke auf IST setzen + current_stock für Verbrauch.
            // Ein Fehler hier darf Speichern und Weiterspringen nicht abbrechen.
            if (article) {
                try { await syncStockOnRestock(a, article, ist, a.quantity ?? 0); } catch {}
            }
        }

        // Protokoll: dieses Fach einmalig als bearbeitet zählen
        await recordSlotChange(slot.id, areas.find(a => a.id === slot.area_id)?.name || '');

        // Bemerkung gehört zum Fach und zum Tag — sie wird mit der Zählung gespeichert.
        // Fehler dürfen das Speichern und Weiterspringen nicht aufhalten.
        try { await saveSlotNotes(popAssignments.map(a => a.id), note); } catch {}

        // Assignments-Cache aktualisieren (neue quantity-Werte)
        qc.invalidateQueries({ queryKey: ['assignments'] });
        qc.invalidateQueries({ queryKey: ['restock-items'] });

        setIsSaving(false);

        // Weiter zum nächsten offenen Fach (falls gewünscht und verfügbar)
        if (advanceToNext) {
            const currentIdx = flatSlots.findIndex(s => s.id === slot.id);
            // Erst nach vorne suchen, dann von vorn weiter: sonst bleiben Fächer,
            // die vor dem aktuellen liegen (Sprung aus dem Raster), unbesucht.
            const isOpen = (s) => s.id !== slot.id && !isSlotDone(s.id);
            const nextSlot = flatSlots.slice(currentIdx + 1).find(isOpen)
                || flatSlots.slice(0, Math.max(currentIdx, 0)).find(isOpen);
            if (nextSlot) {
                const nextAssignments = assignmentsBySlot[nextSlot.id] || [];
                setIstPopover({ slot: nextSlot, assignments: nextAssignments });
                const vals = {};
                const rvals = {};
                nextAssignments.forEach(a => {
                    const todayItem = restockItems.find(r => r.assignment_id === a.id && r.date === today);
                    vals[a.id] = todayItem ? todayItem.quantity : (a.quantity ?? 0);
                    rvals[a.id] = todayItem?.quantity_from_storage != null ? todayItem.quantity_from_storage : '';
                });
                setIstValues(vals);
                setRestockedValues(rvals);
                setNoteValue(getSlotNote(nextAssignments));
                showToast('Bestand gespeichert ✓ → nächstes Fach', 'success');
            } else {
                const offen = Math.max(0, overallProgress.total - overallProgress.done);
                setIstPopover(null);
                showToast(
                    offen > 0
                        ? `Bestand gespeichert ✓ — ${offen} ${offen === 1 ? 'Fach' : 'Fächer'} noch offen`
                        : 'Bestand gespeichert ✓ — Rundgang komplett!',
                    'success'
                );
            }
        } else {
            setIstPopover(null);
            showToast('Bestand gespeichert ✓', 'success');
        }

        // Abschluss prüfen
        setTimeout(() => {
            qc.invalidateQueries({ queryKey: ['restock-items', today] });
        }, 500);
    };

    // ── Loading ────────────────────────────────────────────────────────────────
    if (isInitialLoading) {
        return (
            <div className="flex flex-col items-center justify-center gap-3 py-20">
                <div className="w-8 h-8 border-4 border-status-warn/30 border-t-amber-500 rounded-full animate-spin" />
                <p className="text-sm text-muted-foreground">Lade Lagerplätze…</p>
            </div>
        );
    }

    const areasToShow = restockAreas.filter(area => {
        const furs = (furnitureByArea[area.id] || []).filter(f =>
            (slotsByFurniture[f.id] || []).some(s => (assignmentsBySlot[s.id] || []).length > 0)
        );
        return furs.length > 0;
    });

    if (areasToShow.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center gap-3 py-20 text-center px-6">
                <Package className="w-12 h-12 text-muted-foreground/30" />
                <p className="text-sm font-medium text-muted-foreground">Noch keine Lagerplätze konfiguriert.</p>
                <p className="text-xs text-muted-foreground/60">Bereiche, Möbel und Fächer im Lagerplätze-Bereich anlegen.</p>
            </div>
        );
    }

    return (
        <div className="space-y-4 pb-32">
            {/* Rundgang-Protokoll — nur Manager/Inhaber */}
            <RundgangProtocol />

            {/* Foto-Zählung: Trefferquote (Kalibrierung) — nur Manager */}
            <PhotoCountAccuracy />

            {/* Fach-Basis: Wizard + Fächer ohne Basis — nur Manager */}
            <BaselineStatusCard slots={restockSlots} assignments={assignments} />

            {/* Fächer ohne bestätigte Sortenreihenfolge — nur Manager */}
            <VarietyOrderChecklist slots={restockSlots} assignments={assignments} />

            {/* Fortschrittsbalken */}
            <div className="sticky top-0 z-20 bg-background/90 backdrop-blur-sm border-b border-border/40 px-1 py-2">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="min-w-0">
                        <span className="text-xs font-semibold text-muted-foreground">
                            Rundgang {roundNumber} · {overallProgress.done}/{overallProgress.total} Fächer geprüft
                        </span>
                        {lastCompletedRound?.completed_at && (
                            <p className="text-[10px] text-muted-foreground/70 leading-tight">
                                {lastCompletedRound.round}. Runde {format(new Date(lastCompletedRound.completed_at), 'HH:mm')} abgeschlossen
                            </p>
                        )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        {allDone && (
                            <span className="text-xs font-bold text-status-ok dark:text-status-ok">
                                ✓ Alles erledigt!
                            </span>
                        )}
                        <RundgangCompleteButton
                            isCompleted={!!session?.is_completed}
                            completedAt={session?.completed_at}
                            onComplete={handleCompleteRundgang}
                        />
                    </div>
                </div>
                <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                    <div
                        className="h-full bg-status-ok/70 rounded-full transition-all duration-500"
                        style={{ width: overallProgress.total > 0 ? `${(overallProgress.done / overallProgress.total) * 100}%` : '0%' }}
                    />
                </div>
            </div>

            {/* Bereiche */}
            {areasToShow.map(area => {
                const areaFurniture = (furnitureByArea[area.id] || []).filter(f =>
                    (slotsByFurniture[f.id] || []).some(s => (assignmentsBySlot[s.id] || []).length > 0)
                );
                const isExpanded = expandedAreas[area.id] !== false; // Default: aufgeklappt

                const areaTotal = areaFurniture.reduce((sum, fur) => {
                    return sum + (slotsByFurniture[fur.id] || []).filter(s => (assignmentsBySlot[s.id] || []).length > 0).length;
                }, 0);
                const areaDone = areaFurniture.reduce((sum, fur) => {
                    return sum + (slotsByFurniture[fur.id] || []).filter(s => isSlotDone(s.id)).length;
                }, 0);
                const areaAllDone = areaDone >= areaTotal && areaTotal > 0;

                return (
                    <div key={area.id}>
                        {/* Bereich Header */}
                        <button
                            className="w-full flex items-center gap-2.5 px-1 py-2"
                            onClick={() => setExpandedAreas(prev => ({ ...prev, [area.id]: !isExpanded }))}
                        >
                            <div className="w-6 h-6 rounded-md bg-status-warn/15 flex items-center justify-center shrink-0">
                                <Layers className="w-3.5 h-3.5 text-status-warn" />
                            </div>
                            <span className="text-sm font-semibold text-foreground flex-1 text-left">{area.name}</span>
                            {areaAllDone && (
                                <CheckCircle2 className="w-4 h-4 text-status-ok shrink-0" />
                            )}
                            <span className="text-[10px] text-muted-foreground">{areaDone}/{areaTotal}</span>
                            {isExpanded
                                ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                                : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
                        </button>

                        {isExpanded && (
                            <div className="space-y-3">
                                {areaFurniture.map(fur => {
                                    const furSlots = (slotsByFurniture[fur.id] || []).filter(s =>
                                        (assignmentsBySlot[s.id] || []).length > 0
                                    );
                                    const hasGrid = fur.grid_rows > 0 && fur.grid_cols > 0;
                                    const hasPlacedSlots = hasGrid && furSlots.some(s => s.grid_row != null && s.grid_col != null);

                                    const furDone = furSlots.filter(s => isSlotDone(s.id)).length;
                                    const furAllDone = furDone >= furSlots.length && furSlots.length > 0;

                                    return (
                                        <Card key={fur.id} className={cn(
                                            'overflow-hidden border-border/60 transition-all',
                                            furAllDone && 'opacity-70'
                                        )}>
                                            {/* Möbel Header */}
                                            <div className="flex items-center gap-2.5 px-3 py-2.5 border-b border-border/30 bg-muted/20">
                                                <span className="text-base w-6 text-center shrink-0">
                                                    {FURNITURE_ICONS[fur.type] || '📦'}
                                                </span>
                                                <div className="flex-1 min-w-0">
                                                    <p className="text-sm font-semibold text-foreground truncate">{fur.name}</p>
                                                    <p className="text-[10px] text-muted-foreground">
                                                        {furDone}/{furSlots.length} Fächer · Fach antippen zum Eintragen
                                                    </p>
                                                </div>
                                                {furAllDone && (
                                                    <CheckCircle2 className="w-4 h-4 text-status-ok shrink-0" />
                                                )}
                                            </div>

                                            {/* Grid-Ansicht */}
                                            <div className="p-3">
                                                {hasPlacedSlots ? (
                                                    <RegelGrid
                                                        furniture={fur}
                                                        slots={furSlots}
                                                        assignments={assignments}
                                                        restockItems={roundItems}
                                                        activeSlotId={null}
                                                        onSlotTap={handleSlotTap}
                                                        readOnly={false}
                                                        editMode={false}
                                                        notedSlotIds={notedSlotIds}
                                                    />
                                                ) : (
                                                    /* Fallback: Fächer ohne Grid als klickbare Chips */
                                                    <div className="flex flex-wrap gap-2">
                                                        {furSlots.map(slot => {
                                                            const slotAssignments = assignmentsBySlot[slot.id] || [];
                                                            const done = isSlotDone(slot.id);
                                                            return (
                                                                <button
                                                                    key={slot.id}
                                                                    onClick={() => handleSlotTap(slot, slotAssignments)}
                                                                    className={cn(
                                                                        'flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-medium transition-all active:scale-95',
                                                                        done
                                                                            ? 'bg-status-ok/10 border-status-ok/30 text-status-ok dark:text-status-ok'
                                                                            : 'bg-card border-border hover:border-primary/50 hover:bg-primary/5 text-foreground'
                                                                    )}
                                                                >
                                                                    {done
                                                                        ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                                                        : <Package className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
                                                                    <span className="truncate max-w-[120px]">{slot.name}</span>
                                                                    <span className="text-[10px] text-muted-foreground ml-1">
                                                                        ({slotAssignments.length})
                                                                    </span>
                                                                    {notedSlotIds.has(slot.id) && (
                                                                        <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" title="Bemerkung vorhanden" />
                                                                    )}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        </Card>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                );
            })}

            {/* IST-Eingabe Popup */}
            {istPopover && (
                <div
                    className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-background/60 backdrop-blur-sm p-0 sm:p-4"
                    onClick={() => !isSaving && setIstPopover(null)}
                >
                    <div
                        className="bg-card border border-border rounded-t-2xl sm:rounded-2xl w-full sm:max-w-sm shadow-xl"
                        onClick={e => e.stopPropagation()}
                    >
                        {/* Popup Header */}
                        <div className="flex items-center justify-between px-4 pt-4 pb-2 border-b border-border/40">
                            <div>
                                <h4 className="text-sm font-bold text-foreground">
                                    {istPopover.slot?.name || istPopover.slot?.full_name}
                                </h4>
                                <p className="text-[11px] text-muted-foreground">Wieviel ist gerade im Fach?</p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                                <button
                                    onClick={() => setPhotoCountOpen(true)}
                                    className="flex items-center gap-1.5 h-9 px-2.5 rounded-lg bg-primary/10 text-primary text-[11px] font-bold active:scale-95"
                                >
                                    <Camera className="w-3.5 h-3.5" /> Foto zählen
                                </button>
                                <button
                                    onClick={() => { setPhotoCountOpen(false); !isSaving && setIstPopover(null); }}
                                    className="text-muted-foreground hover:text-foreground p-1"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>

                        {/* Artikel */}
                        <div className="px-4 py-3 space-y-3 max-h-[60vh] overflow-y-auto">
                            {istPopover.assignments.map(a => {
                                const val = istValues[a.id] ?? 0;
                                const unit = stockUnit(articles.find(x => x.id === a.article_id));
                                const hasMin = a.min_stock != null && a.min_stock > 0;
                                const needed = hasMin ? Math.max(0, a.min_stock - val) : null;
                                const ratio = hasMin ? val / a.min_stock : 1;

                                let needColor = 'text-status-ok dark:text-status-ok';
                                if (hasMin) {
                                    if (ratio < 0.5) needColor = 'text-destructive';
                                    else if (ratio < 1) needColor = 'text-status-warn dark:text-status-warn';
                                }

                                return (
                                    <div key={a.id} className="space-y-2 p-3 rounded-xl bg-muted/20 border border-border/30">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-sm font-bold text-foreground truncate flex-1">{a.article_name}</span>
                                            <span className="text-[10px] text-muted-foreground shrink-0">{unit}</span>
                                            {hasMin && (
                                                <Badge variant="outline" className="text-[10px] px-1.5 py-0 shrink-0">
                                                    Soll: {a.min_stock}
                                                </Badge>
                                            )}
                                        </div>

                                        {/* Großes IST-Input mit ±-Stepper */}
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => setIstValues(prev => ({ ...prev, [a.id]: Math.max(0, (prev[a.id] ?? 0) - 1) }))}
                                                className="w-12 h-14 flex items-center justify-center rounded-xl border-2 border-border bg-card text-2xl font-bold text-muted-foreground hover:text-primary hover:border-primary transition-colors active:scale-95 shrink-0"
                                            >−</button>
                                            <input
                                                type="number"
                                                inputMode="numeric"
                                                min="0"
                                                max={hasMin ? a.min_stock : undefined}
                                                value={val}
                                                onChange={e => {
                                                    const parsed = parseInt(e.target.value);
                                                    setIstValues(prev => ({
                                                        ...prev,
                                                        [a.id]: isNaN(parsed) ? 0 : Math.max(0, parsed),
                                                    }));
                                                }}
                                                onKeyDown={e => {
                                                    if (e.key === 'Enter') {
                                                        e.preventDefault();
                                                        handleSaveIst(true);
                                                    }
                                                }}
                                                className="flex-1 text-center font-bold text-2xl h-14 rounded-xl border-2 border-border bg-background focus:outline-none focus:border-primary focus:ring-0 transition-colors"
                                                autoFocus={istPopover.assignments.indexOf(a) === 0}
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setIstValues(prev => ({ ...prev, [a.id]: Math.max(0, (prev[a.id] ?? 0) + 1) }))}
                                                className="w-12 h-14 flex items-center justify-center rounded-xl border-2 border-border bg-card text-2xl font-bold text-muted-foreground hover:text-primary hover:border-primary transition-colors active:scale-95 shrink-0"
                                            >+</button>
                                        </div>

                                        {/* Aufgefüllt (aus Keller) — optional */}
                                        <div className="space-y-1">
                                            <label className="text-[11px] text-muted-foreground font-medium">
                                                Aufgefüllt (aus Keller mitgebracht)
                                            </label>
                                            <input
                                                type="number"
                                                inputMode="numeric"
                                                min="0"
                                                placeholder={hasMin ? `Bedarf: +${needed}` : '0'}
                                                value={restockedValues[a.id] ?? ''}
                                                onChange={e => {
                                                    const parsed = parseInt(e.target.value);
                                                    setRestockedValues(prev => ({
                                                        ...prev,
                                                        [a.id]: isNaN(parsed) ? '' : Math.max(0, parsed),
                                                    }));
                                                }}
                                                className="w-full text-center font-semibold text-lg h-11 rounded-xl border border-border bg-background focus:outline-none focus:border-primary focus:ring-0 transition-colors"
                                            />
                                        </div>

                                        {/* Soll / Bedarf */}
                                        {hasMin && (
                                            <div className="flex items-center justify-between text-[11px]">
                                                <span className="text-muted-foreground">Soll: {a.min_stock}</span>
                                                <span className={cn('font-semibold', needColor)}>
                                                    {needed === 0
                                                        ? '✓ Voll'
                                                        : `Bedarf: +${needed}`}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}

                            {/* Bemerkung (optional) — unter der IST-Eingabe des Fachs.
                                Nie Pflicht, hält das Weiterspringen nicht auf. */}
                            <div className="space-y-1">
                                <label className="text-[11px] text-muted-foreground font-medium">
                                    Bemerkung (optional)
                                </label>
                                <input
                                    type="text"
                                    maxLength={120}
                                    value={noteValue}
                                    onChange={e => setNoteValue(e.target.value)}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            handleSaveIst(true);
                                        }
                                    }}
                                    placeholder="z. B. welche Edition liegt gerade"
                                    className="w-full h-11 px-3 rounded-xl border border-border bg-background text-[13.5px] text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary focus:ring-0 transition-colors"
                                />
                            </div>
                        </div>

                        {/* Speichern Button */}
                        <div className="px-4 pb-6 pt-3 border-t border-border/40 space-y-2">
                            <Button
                                className="w-full h-12 text-base font-semibold"
                                onClick={() => handleSaveIst(true)}
                                disabled={isSaving}
                            >
                                {isSaving ? (
                                    <span className="flex items-center gap-2">
                                        <div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                                        Speichern…
                                    </span>
                                ) : 'Bestand speichern → nächstes Fach'}
                            </Button>
                            <Button
                                variant="outline"
                                className="w-full h-10 text-sm"
                                onClick={() => handleSaveIst(false)}
                                disabled={isSaving}
                            >
                                Speichern & schließen
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {/* Foto-Zählung für das aktuelle Fach */}
            {istPopover && (
                <PhotoCountSheet
                    open={photoCountOpen}
                    slot={istPopover.slot}
                    assignments={istPopover.assignments}
                    onClose={() => setPhotoCountOpen(false)}
                    onApplied={(values) => {
                        setIstValues(prev => ({ ...prev, ...values }));
                        setPhotoCountOpen(false);
                        showToast('Foto-Zählung übernommen — bitte prüfen und speichern', 'success');
                    }}
                />
            )}

            {/* Abschluss-Sheet */}
            <Sheet open={showCompletionSummary} onOpenChange={setShowCompletionSummary}>
                <SheetContent side="bottom" className="rounded-t-2xl pb-8 px-6 pt-6 max-h-[85vh] overflow-y-auto">
                    <div className="space-y-4">
                        <div className="text-center space-y-1">
                            <div className="text-4xl">✅</div>
                            <h2 className="text-xl font-bold text-foreground">Rundgang komplett!</h2>
                            <p className="text-sm text-muted-foreground">
                                Alle {overallProgress.total} Fächer geprüft
                            </p>
                        </div>
                        <Button className="w-full" onClick={() => setShowCompletionSummary(false)}>
                            Schließen
                        </Button>
                    </div>
                </SheetContent>
            </Sheet>
        </div>
    );
}