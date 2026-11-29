import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { STALE } from '@/lib/queryUtils';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { haptics } from '@/components/utils/haptics';
import { usePermissions } from '@/components/auth/usePermissions';
import { getUserDisplayName } from '@/lib/userDisplayName';
import {
    Siren, ShieldAlert, Flame, AlertTriangle, Pill, HardHat, Camera, Trash2,
} from 'lucide-react';

const TYPE_META = {
    medizinisch:   { label: 'Medizinisch',   icon: Siren },
    gewalt:        { label: 'Gewalt',        icon: ShieldAlert },
    feuer:         { label: 'Feuer',         icon: Flame },
    ueberfall:     { label: 'Überfall',      icon: AlertTriangle },
    diebstahl:     { label: 'Diebstahl',     icon: AlertTriangle },
    drogen:        { label: 'Drogen',        icon: Pill },
    arbeitsunfall: { label: 'Arbeitsunfall', icon: HardHat },
};

const SEVERITIES = [
    { value: 'gering', label: 'gering' },
    { value: 'mittel', label: 'mittel' },
    { value: 'schwer', label: 'schwer' },
];

const WHERE_OPTIONS = ['Innen', 'Außen/Raucherbereich', 'WC', 'Eingang', 'Theke', 'Sonstiges'];

const MEASURES = ['112 gerufen', '110 gerufen', 'Erste Hilfe', 'Person rausgeworfen', 'Kamera gesichert', 'Arzt'];

const initialForm = () => ({
    type: '',
    severity: 'mittel',
    where: '',
    what: '',
    who: '',
    injured: false,
    alcohol_involved: false,
    measures: [],
    photos: [],
    incident_time: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
});

export default function IncidentReportSheet({ open, onOpenChange }) {
    const queryClient = useQueryClient();
    const permissions = usePermissions();
    const [form, setForm] = useState(initialForm);
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState(false);

    const { data: user } = useQuery({
        queryKey: ['user'],
        queryFn: () => base44.auth.me(),
        staleTime: STALE.MEDIUM,
    });

    const today = format(new Date(), 'yyyy-MM-dd');
    const { data: shiftStaff = '' } = useQuery({
        queryKey: ['incident-shift-staff', today],
        queryFn: async () => {
            const shifts = await base44.entities.Shift.filter({ date: today });
            const names = [...new Set((shifts || []).map(s => s.employee_name).filter(Boolean))];
            return names.join(', ');
        },
        enabled: open,
        staleTime: STALE.MEDIUM,
    });

    const set = (field, value) => setForm(f => ({ ...f, [field]: value }));

    const toggleMeasure = (measure) => {
        haptics.selection();
        setForm(f => ({
            ...f,
            measures: f.measures.includes(measure)
                ? f.measures.filter(m => m !== measure)
                : [...f.measures, measure],
        }));
    };

    const handlePhotoUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploading(true);
        try {
            const { file_url } = await base44.integrations.Core.UploadFile({ file });
            setForm(f => ({ ...f, photos: [...f.photos, file_url] }));
        } catch (err) {
            toast.error(`Upload fehlgeschlagen: ${err?.message || 'Unbekannt'}`);
        } finally {
            setUploading(false);
            e.target.value = '';
        }
    };

    const removePhoto = (idx) => {
        setForm(f => ({ ...f, photos: f.photos.filter((_, i) => i !== idx) }));
    };

    const close = () => {
        onOpenChange(false);
        setForm(initialForm());
    };

    const handleSave = async () => {
        if (!form.what.trim()) {
            toast.error('Bitte beschreiben, was passiert ist');
            return;
        }
        if (!form.type) {
            toast.error('Bitte die Art des Vorfalls wählen');
            return;
        }
        setSaving(true);
        try {
            await base44.entities.Incident.create({
                type: form.type,
                severity: form.severity,
                where: form.where || undefined,
                what: form.what.trim(),
                who: form.who.trim() || undefined,
                injured: form.injured,
                alcohol_involved: form.alcohol_involved,
                measures_taken: form.measures.length ? form.measures.join(', ') : undefined,
                photos: form.photos,
                incident_time: form.incident_time ? new Date(form.incident_time).toISOString() : new Date().toISOString(),
                shift_staff: shiftStaff || undefined,
                created_by_name: getUserDisplayName({ employeeName: permissions.employeeName, user }),
                status: 'aktiv',
            });
            queryClient.invalidateQueries({ queryKey: ['incidents'] });
            queryClient.invalidateQueries({ queryKey: ['my-incidents'] });
            haptics.success?.();
            toast.success('Vorfall gemeldet', { description: 'Manager sehen den Vorfall jetzt in der Übersicht.' });
            close();
        } catch (err) {
            toast.error(`Melden fehlgeschlagen: ${err?.message || 'Unbekannt'}`);
        } finally {
            setSaving(false);
        }
    };

    return (
        <Sheet open={open} onOpenChange={(v) => (v ? onOpenChange(true) : close())}>
            <SheetContent side="bottom" className="rounded-t-2xl p-0 max-h-[92vh] flex flex-col">
                <SheetHeader className="px-5 pt-4 pb-3 border-b border-border/50">
                    <SheetTitle className="text-[15px] font-semibold text-foreground">Vorfall melden</SheetTitle>
                </SheetHeader>

                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
                    {/* Art */}
                    <Field label="Art">
                        <div className="grid grid-cols-2 gap-2">
                            {Object.entries(TYPE_META).map(([value, meta]) => {
                                const Icon = meta.icon;
                                const active = form.type === value;
                                return (
                                    <button
                                        key={value}
                                        type="button"
                                        onClick={() => { haptics.selection(); set('type', value); }}
                                        className={cn(
                                            'flex items-center gap-2 rounded-2xl border px-3 py-3 min-h-[52px] text-[13.5px] font-medium transition-all active:scale-[0.98] text-left',
                                            active
                                                ? 'border-primary bg-primary/10 text-foreground'
                                                : 'border-border bg-card text-muted-foreground'
                                        )}
                                    >
                                        <Icon className={cn('w-4 h-4 shrink-0', active ? 'text-primary' : 'text-muted-foreground')} />
                                        <span className="truncate">{meta.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </Field>

                    {/* Schweregrad */}
                    <Field label="Schweregrad">
                        <div className="grid grid-cols-3 gap-2">
                            {SEVERITIES.map(s => {
                                const active = form.severity === s.value;
                                return (
                                    <button
                                        key={s.value}
                                        type="button"
                                        onClick={() => { haptics.selection(); set('severity', s.value); }}
                                        className={cn(
                                            'rounded-2xl border py-3 min-h-[48px] text-[13.5px] font-medium capitalize transition-all active:scale-[0.98]',
                                            active
                                                ? s.value === 'schwer'
                                                    ? 'border-status-danger bg-status-danger/10 text-status-danger'
                                                    : s.value === 'mittel'
                                                        ? 'border-status-warn bg-status-warn/10 text-status-warn'
                                                        : 'border-status-ok bg-status-ok/10 text-status-ok'
                                                : 'border-border bg-card text-muted-foreground'
                                        )}
                                    >
                                        {s.label}
                                    </button>
                                );
                            })}
                        </div>
                    </Field>

                    {/* Ort */}
                    <Field label="Ort">
                        <div className="flex flex-wrap gap-2">
                            {WHERE_OPTIONS.map(option => {
                                const active = form.where === option;
                                return (
                                    <button
                                        key={option}
                                        type="button"
                                        onClick={() => { haptics.selection(); set('where', active ? '' : option); }}
                                        className={cn(
                                            'rounded-full border px-3.5 py-2.5 min-h-[44px] text-[13.5px] font-medium transition-all active:scale-[0.98]',
                                            active
                                                ? 'border-primary bg-primary/10 text-foreground'
                                                : 'border-border bg-card text-muted-foreground'
                                        )}
                                    >
                                        {option}
                                    </button>
                                );
                            })}
                        </div>
                    </Field>

                    {/* Was ist passiert */}
                    <Field label="Was ist passiert?" required>
                        <Textarea
                            autoFocus
                            value={form.what}
                            onChange={e => set('what', e.target.value)}
                            rows={4}
                            placeholder="Kurz beschreiben, was passiert ist…"
                            className="text-[13.5px] rounded-2xl"
                        />
                    </Field>

                    {/* Wer */}
                    <Field label="Wer? (optional)">
                        <Input
                            value={form.who}
                            onChange={e => set('who', e.target.value)}
                            placeholder="Gast, Mitarbeiter, Unbekannt…"
                            className="h-12 rounded-2xl text-[13.5px]"
                        />
                    </Field>

                    {/* Schalter */}
                    <div className="space-y-2">
                        <SwitchRow
                            label="Person verletzt"
                            checked={form.injured}
                            onChange={v => set('injured', v)}
                        />
                        <SwitchRow
                            label="Alkohol im Spiel"
                            checked={form.alcohol_involved}
                            onChange={v => set('alcohol_involved', v)}
                        />
                    </div>

                    {/* Maßnahmen */}
                    <Field label="Maßnahmen">
                        <div className="flex flex-wrap gap-2">
                            {MEASURES.map(measure => {
                                const active = form.measures.includes(measure);
                                return (
                                    <button
                                        key={measure}
                                        type="button"
                                        onClick={() => toggleMeasure(measure)}
                                        className={cn(
                                            'rounded-full border px-3.5 py-2.5 min-h-[44px] text-[13.5px] font-medium transition-all active:scale-[0.98]',
                                            active
                                                ? 'border-status-ok bg-status-ok/10 text-status-ok'
                                                : 'border-border bg-card text-muted-foreground'
                                        )}
                                    >
                                        {measure}
                                    </button>
                                );
                            })}
                        </div>
                    </Field>

                    {/* Fotos */}
                    <Field label={`Fotos (${form.photos.length}/5)`}>
                        <div className="grid grid-cols-3 gap-2">
                            {form.photos.map((url, idx) => (
                                <div key={idx} className="relative aspect-square rounded-2xl overflow-hidden bg-muted">
                                    <img src={url} alt={`Foto ${idx + 1}`} className="w-full h-full object-cover" />
                                    <button
                                        type="button"
                                        onClick={() => removePhoto(idx)}
                                        className="absolute top-1 right-1 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            ))}
                            {form.photos.length < 5 && (
                                <label className="aspect-square rounded-2xl border-2 border-dashed border-border flex flex-col items-center justify-center gap-1 text-muted-foreground cursor-pointer transition-all">
                                    <Camera className="w-5 h-5" />
                                    <span className="text-[11px] font-medium">{uploading ? '…' : 'Foto'}</span>
                                    <input
                                        type="file"
                                        accept="image/*"
                                        onChange={handlePhotoUpload}
                                        className="hidden"
                                        disabled={uploading}
                                    />
                                </label>
                            )}
                        </div>
                    </Field>

                    {/* Zeitpunkt */}
                    <Field label="Zeitpunkt">
                        <Input
                            type="datetime-local"
                            value={form.incident_time}
                            onChange={e => set('incident_time', e.target.value)}
                            className="h-12 rounded-2xl text-[13.5px]"
                        />
                    </Field>
                </div>

                <div className="px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-border/50 bg-card">
                    <div className="flex gap-2">
                        <Button
                            type="button"
                            onClick={handleSave}
                            disabled={saving || uploading}
                            className="flex-1 h-11 rounded-xl font-semibold"
                        >
                            {saving ? 'Wird gemeldet…' : 'Vorfall melden'}
                        </Button>
                        <Button type="button" variant="ghost" onClick={close} className="h-11 rounded-xl px-5">
                            Abbrechen
                        </Button>
                    </div>
                </div>
            </SheetContent>
        </Sheet>
    );
}

function Field({ label, required, children }) {
    return (
        <div>
            <p className="text-[11.5px] font-medium text-muted-foreground mb-2">
                {label}{required && <span className="text-status-danger ml-0.5">*</span>}
            </p>
            {children}
        </div>
    );
}

function SwitchRow({ label, checked, onChange }) {
    return (
        <div className="flex items-center justify-between rounded-2xl border border-border bg-card px-4 py-3 min-h-[52px]">
            <span className="text-[13.5px] font-medium text-foreground">{label}</span>
            <Switch checked={checked} onCheckedChange={onChange} />
        </div>
    );
}