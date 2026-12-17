import React from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { Button } from '@/components/ui/button';
import { Plus, X, Sparkles, FileText, GripVertical, AlertTriangle, Loader2 } from 'lucide-react';

const isPdf = url => !!url?.toLowerCase().endsWith('.pdf');

/**
 * Seiten eines Belegs: Miniaturen in Seitenreihenfolge (per Drag änderbar),
 * einzelne Seiten löschbar. Ausgelesen wird erst auf Knopfdruck über alle Seiten.
 */
export default function ReceiptPages({ pages, onAdd, onRemove, onReorder, onExtract, busy, failed, extracting }) {
    return (
        <div className="space-y-3 py-1">
            <div className="flex items-baseline justify-between gap-2">
                <p className="text-sm font-semibold text-foreground">
                    {pages.length === 1 ? '1 Seite' : `${pages.length} Seiten`}
                </p>
                <p className="text-[11px] text-muted-foreground">Reihenfolge per Ziehen ändern</p>
            </div>

            {failed && (
                <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5">
                    <AlertTriangle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
                    <div className="text-[12px] leading-relaxed">
                        <p className="font-semibold text-destructive">Auslesung fehlgeschlagen</p>
                        <p className="text-muted-foreground">Der Beleg bleibt mit dem Original gespeichert — einfach erneut versuchen.</p>
                    </div>
                </div>
            )}

            {pages.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border/60 px-4 py-8 text-center text-[12px] text-muted-foreground">
                    Noch keine Seite — Beleg aufnehmen oder Datei wählen.
                </div>
            ) : (
                <DragDropContext onDragEnd={result => {
                    if (!result.destination) return;
                    if (result.source.index === result.destination.index) return;
                    onReorder(result.source.index, result.destination.index);
                }}>
                    <Droppable droppableId="receipt-pages" direction="horizontal">
                        {provided => (
                            <div ref={provided.innerRef} {...provided.droppableProps} className="grid grid-cols-3 gap-2">
                                {pages.map((page, index) => (
                                    <Draggable key={page.id} draggableId={page.id} index={index}>
                                        {(dragProvided, snapshot) => (
                                            <div ref={dragProvided.innerRef} {...dragProvided.draggableProps}
                                                className={`relative ${snapshot.isDragging ? 'z-50' : ''}`}>
                                                <div {...dragProvided.dragHandleProps}
                                                    className="aspect-[3/4] rounded-xl border border-border/50 bg-secondary/20 overflow-hidden flex items-center justify-center">
                                                    {isPdf(page.url)
                                                        ? <FileText className="w-6 h-6 text-primary" />
                                                        : <img src={page.url} alt={`Seite ${index + 1}`} className="w-full h-full object-cover" draggable={false} />}
                                                </div>
                                                <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-background/85 backdrop-blur text-[10px] font-semibold text-foreground">
                                                    {index + 1}
                                                </span>
                                                <span className="absolute top-1 left-1 p-0.5 rounded bg-background/70 text-muted-foreground">
                                                    <GripVertical className="w-3 h-3" />
                                                </span>
                                                <button type="button" onClick={() => onRemove(page.id)} disabled={busy}
                                                    aria-label={`Seite ${index + 1} löschen`}
                                                    className="absolute -top-1.5 -right-1.5 w-6 h-6 min-w-0 min-h-0 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center shadow disabled:opacity-50">
                                                    <X className="w-3.5 h-3.5" />
                                                </button>
                                            </div>
                                        )}
                                    </Draggable>
                                ))}
                                {provided.placeholder}
                            </div>
                        )}
                    </Droppable>
                </DragDropContext>
            )}

            <Button variant="outline" onClick={onAdd} disabled={busy}
                className="w-full h-10 gap-1.5">
                <Plus className="w-4 h-4" /> Weitere Seite
            </Button>

            <Button onClick={onExtract} disabled={busy || pages.length === 0}
                className="w-full h-10 gap-1.5 bg-status-warn/70 hover:bg-status-warn/70 text-white">
                {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                {extracting ? 'Liest aus…' : failed ? 'Erneut auslesen' : 'Auslesen'}
            </Button>
        </div>
    );
}