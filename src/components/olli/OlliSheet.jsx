import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Loader2 } from 'lucide-react';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { base44 } from '@/api/base44Client';
import { OLLI_IMAGE } from '@/lib/olli';
import { cn } from '@/lib/utils';

const GREETING =
    'Moin! Ich bin Olli. Frag mich zu deiner Schicht, deinen Stunden, offenen Aufgaben, Öffnungszeiten, Rezepten oder zum Bestand.';

export default function OlliSheet({ open, onOpenChange }) {
    const [messages, setMessages] = useState([{ role: 'assistant', content: GREETING }]);
    const [input, setInput] = useState('');
    const [sending, setSending] = useState(false);
    const [error, setError] = useState(null);
    const scrollRef = useRef(null);

    useEffect(() => {
        const el = scrollRef.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [messages, sending, open]);

    const send = async () => {
        const text = input.trim();
        if (!text || sending) return;
        const history = [...messages, { role: 'user', content: text }];
        setMessages(history);
        setInput('');
        setSending(true);
        setError(null);
        try {
            const res = await base44.functions.invoke('olliChat', {
                messages: history.slice(-8).map(m => ({ role: m.role, content: m.content })),
            });
            const answer = res?.data?.answer;
            setMessages(prev => [...prev, {
                role: 'assistant',
                content: answer || 'Dazu finde ich gerade nichts in deinen Daten.',
            }]);
        } catch {
            setError('Ich komme gerade nicht durch. Versuch es gleich noch einmal.');
        } finally {
            setSending(false);
        }
    };

    return (
        <Drawer open={open} onOpenChange={onOpenChange}>
            <DrawerContent className="bg-card border-border max-h-[85vh]">
                <DrawerHeader className="border-b border-border pb-3">
                    <div className="flex items-center gap-3">
                        <img src={OLLI_IMAGE} alt="Olli" className="w-9 h-9 object-contain shrink-0" />
                        <div className="min-w-0">
                            <DrawerTitle className="text-foreground text-base leading-tight">Olli</DrawerTitle>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                                Antwortet nur mit Daten, die du sehen darfst
                            </p>
                        </div>
                    </div>
                </DrawerHeader>

                <div ref={scrollRef} className="overflow-y-auto px-4 py-3 space-y-2.5 max-h-[52vh]">
                    {messages.map((m, i) => (
                        <div key={i} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                            <p className={cn(
                                'max-w-[85%] rounded-2xl px-3 py-2 text-[13.5px] leading-snug whitespace-pre-wrap',
                                m.role === 'user'
                                    ? 'bg-primary text-primary-foreground rounded-br-md'
                                    : 'bg-surface text-foreground border border-border rounded-bl-md'
                            )}>
                                {m.content}
                            </p>
                        </div>
                    ))}
                    {sending && (
                        <div className="flex justify-start">
                            <p className="rounded-2xl bg-surface border border-border px-3 py-2 text-[13px] text-muted-foreground flex items-center gap-2">
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                Olli schaut nach…
                            </p>
                        </div>
                    )}
                    {error && <p className="text-[12px] text-status-danger px-1">{error}</p>}
                </div>

                <div className="border-t border-border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex items-end gap-2">
                    <textarea
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                send();
                            }
                        }}
                        rows={1}
                        placeholder="Frag Olli…"
                        className="flex-1 resize-none rounded-xl bg-surface border border-border px-3 py-2.5 text-[13.5px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary/50 max-h-28"
                    />
                    <button
                        onClick={send}
                        disabled={sending || !input.trim()}
                        aria-label="Senden"
                        className="w-11 h-11 shrink-0 rounded-xl bg-primary text-primary-foreground flex items-center justify-center disabled:opacity-40 active:scale-95 transition-transform"
                    >
                        <ArrowUp className="w-5 h-5" />
                    </button>
                </div>
            </DrawerContent>
        </Drawer>
    );
}