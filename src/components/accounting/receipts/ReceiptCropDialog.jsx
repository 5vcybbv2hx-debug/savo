import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Loader2, RotateCcw, Crop, Maximize2 } from 'lucide-react';
import { toast } from 'sonner';
import { detectCorners, warpReceipt, loadImage, scanFileName } from '@/lib/receiptScan';

const FULL_FRAME = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
const clamp01 = v => Math.min(1, Math.max(0, v));

/**
 * Zuschnitt-Vorschlag nach der Aufnahme: Ecken aus der Kantenerkennung,
 * per Drag korrigierbar. Danach Perspektivkorrektur, Begradigung und
 * Graustufen-JPEG (max. 2000 px Kantenlänge).
 */
export default function ReceiptCropDialog({ open, file, onCancel, onDone }) {
    const boxRef = useRef(null);
    const dragRef = useRef(null);
    const [img, setImg] = useState(null);
    const [corners, setCorners] = useState(FULL_FRAME);
    const [processing, setProcessing] = useState(false);

    const src = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);

    useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);

    useEffect(() => {
        if (!open || !file) return undefined;
        let cancelled = false;
        setImg(null);
        setCorners(FULL_FRAME);
        loadImage(file)
            .then(loaded => {
                if (cancelled) return;
                setImg(loaded);
                setCorners(detectCorners(loaded));
            })
            .catch(() => { if (!cancelled) toast.error('Bild konnte nicht geladen werden'); });
        return () => { cancelled = true; };
    }, [open, file]);

    const moveCorner = event => {
        const index = dragRef.current;
        if (index == null || !boxRef.current) return;
        const rect = boxRef.current.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const x = clamp01((event.clientX - rect.left) / rect.width);
        const y = clamp01((event.clientY - rect.top) / rect.height);
        setCorners(prev => prev.map((c, i) => (i === index ? { x, y } : c)));
    };

    const apply = async (useFullFrame = false) => {
        if (!img) return;
        setProcessing(true);
        try {
            const result = await warpReceipt(img, useFullFrame ? FULL_FRAME : corners);
            if (!result?.blob) throw new Error('Zuschnitt fehlgeschlagen');
            onDone(new File([result.blob], scanFileName(), { type: 'image/jpeg' }));
        } catch {
            toast.error('Zuschnitt fehlgeschlagen');
        } finally {
            setProcessing(false);
        }
    };

    const polygon = corners.map(c => `${c.x},${c.y}`).join(' ');

    return (
        <Dialog open={open} onOpenChange={o => !o && !processing && onCancel()}>
            <DialogContent className="sm:max-w-lg max-h-[92vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Zuschnitt prüfen</DialogTitle>
                </DialogHeader>

                <div className="space-y-3">
                    <p className="text-[11px] text-muted-foreground">
                        Ecken ziehen, bis der Beleg genau im Rahmen liegt. Danach wird er begradigt und in Graustufen gespeichert.
                    </p>

                    <div ref={boxRef} className="relative mx-auto select-none touch-none rounded-xl overflow-hidden border border-border/50 bg-black"
                        onPointerMove={moveCorner}
                        onPointerUp={() => { dragRef.current = null; }}
                        onPointerCancel={() => { dragRef.current = null; }}>
                        {src && <img src={src} alt="Beleg" className="block w-full h-auto" draggable={false} />}
                        {!img && (
                            <div className="aspect-[3/4] flex items-center justify-center">
                                <Loader2 className="w-6 h-6 text-white/70 animate-spin" />
                            </div>
                        )}
                        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 1 1" preserveAspectRatio="none">
                            <polygon points={polygon} fill="rgba(0,153,219,0.14)"
                                stroke="hsl(var(--primary))" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                        </svg>
                        {img && corners.map((c, index) => (
                            <button key={index} type="button"
                                aria-label={`Ecke ${index + 1}`}
                                onPointerDown={event => {
                                    event.preventDefault();
                                    event.currentTarget.setPointerCapture?.(event.pointerId);
                                    dragRef.current = index;
                                }}
                                style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}
                                className="absolute w-7 h-7 min-w-0 min-h-0 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary border-2 border-white shadow-lg touch-none" />
                        ))}
                    </div>
                </div>

                <DialogFooter className="flex-col gap-2 sm:flex-col">
                    <Button onClick={() => apply(false)} disabled={!img || processing}
                        className="w-full h-11 gap-2">
                        {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crop className="w-4 h-4" />}
                        {processing ? 'Wird begradigt…' : 'Zuschneiden & übernehmen'}
                    </Button>
                    <div className="flex gap-2 w-full">
                        <Button variant="outline" size="sm" onClick={() => img && setCorners(detectCorners(img))}
                            disabled={!img || processing} className="flex-1 h-9 gap-1.5">
                            <RotateCcw className="w-3.5 h-3.5" /> Vorschlag
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => apply(true)}
                            disabled={!img || processing} className="flex-1 h-9 gap-1.5">
                            <Maximize2 className="w-3.5 h-3.5" /> Ganzes Bild
                        </Button>
                        <Button variant="ghost" size="sm" onClick={onCancel}
                            disabled={processing} className="flex-1 h-9">
                            Abbrechen
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}