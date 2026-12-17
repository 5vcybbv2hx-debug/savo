import React, { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Camera, Upload, Loader2 } from 'lucide-react';

/**
 * Scan-Modus: Live-Kamera mit 4:3-Rahmen und Hinweis „Beleg in den Rahmen".
 * Ohne Kamera (Desktop / verweigerter Zugriff) bleibt derselbe Ablauf über
 * einen Datei-Upload erreichbar.
 */
export default function ScanCaptureDialog({ open, onClose, onCapture }) {
    const videoRef = useRef(null);
    const streamRef = useRef(null);
    const fileRef = useRef(null);
    const [state, setState] = useState('starting'); // starting | live | denied

    const stopStream = () => {
        streamRef.current?.getTracks().forEach(track => track.stop());
        streamRef.current = null;
    };

    useEffect(() => {
        if (!open) { stopStream(); return undefined; }
        let cancelled = false;
        setState('starting');

        (async () => {
            try {
                if (!navigator.mediaDevices?.getUserMedia) throw new Error('keine Kamera');
                const stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } },
                    audio: false,
                });
                if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
                streamRef.current = stream;
                setState('live');
            } catch {
                if (!cancelled) setState('denied');
            }
        })();

        return () => { cancelled = true; stopStream(); };
    }, [open]);

    useEffect(() => {
        if (state === 'live' && videoRef.current && streamRef.current) {
            videoRef.current.srcObject = streamRef.current;
            videoRef.current.play().catch(() => {});
        }
    }, [state, open]);

    const capture = () => {
        const video = videoRef.current;
        if (!video || !video.videoWidth) return;
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        // Mittelausschnitt im 4:3-Format des Rahmens
        const ratio = 4 / 3;
        let cw = vw;
        let ch = Math.round(vw / ratio);
        if (ch > vh) { ch = vh; cw = Math.round(vh * ratio); }
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        canvas.getContext('2d').drawImage(video, (vw - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, cw, ch);
        canvas.toBlob(blob => {
            if (!blob) return;
            stopStream();
            onCapture(new File([blob], `beleg-${Date.now()}.jpg`, { type: 'image/jpeg' }));
        }, 'image/jpeg', 0.95);
    };

    const pickFile = event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        stopStream();
        onCapture(file);
    };

    return (
        <Dialog open={open} onOpenChange={o => !o && onClose()}>
            <DialogContent className="sm:max-w-md p-0 overflow-hidden gap-0">
                <DialogHeader className="px-4 pt-4 pb-2">
                    <DialogTitle>Beleg scannen</DialogTitle>
                </DialogHeader>

                <div className="relative bg-black aspect-[4/3] w-full overflow-hidden">
                    {state === 'live' && (
                        <>
                            <video ref={videoRef} playsInline muted autoPlay
                                className="absolute inset-0 w-full h-full object-cover" />
                            <div className="absolute inset-4 border-2 border-white/80 rounded-lg pointer-events-none">
                                {[['top-0 left-0', 'border-t-4 border-l-4 rounded-tl-lg'],
                                  ['top-0 right-0', 'border-t-4 border-r-4 rounded-tr-lg'],
                                  ['bottom-0 left-0', 'border-b-4 border-l-4 rounded-bl-lg'],
                                  ['bottom-0 right-0', 'border-b-4 border-r-4 rounded-br-lg']].map(([pos, cls]) => (
                                    <span key={pos} className={`absolute w-6 h-6 border-white ${pos} ${cls}`} />
                                ))}
                                <span className="absolute inset-x-0 bottom-3 text-center text-[12px] font-medium text-white drop-shadow">
                                    Beleg in den Rahmen
                                </span>
                            </div>
                        </>
                    )}

                    {state === 'starting' && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white/80">
                            <Loader2 className="w-6 h-6 animate-spin" />
                            <p className="text-xs">Kamera startet…</p>
                        </div>
                    )}

                    {state === 'denied' && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-white/80">
                            <Camera className="w-8 h-8 opacity-60" />
                            <p className="text-sm font-medium text-white">Keine Kamera verfügbar</p>
                            <p className="text-[11px]">Zugriff verweigert oder kein Kameragerät — Beleg als Datei wählen.</p>
                        </div>
                    )}
                </div>

                <div className="p-4 space-y-2">
                    {state === 'live' ? (
                        <Button onClick={capture} className="w-full h-11 gap-2">
                            <Camera className="w-4 h-4" /> Aufnehmen
                        </Button>
                    ) : (
                        <Button onClick={() => fileRef.current?.click()} className="w-full h-11 gap-2">
                            <Upload className="w-4 h-4" /> Datei wählen
                        </Button>
                    )}
                    <Button variant="outline" onClick={onClose} className="w-full h-10">
                        Abbrechen
                    </Button>
                    <input ref={fileRef} type="file" accept="image/*" onChange={pickFile} className="hidden" />
                </div>
            </DialogContent>
        </Dialog>
    );
}