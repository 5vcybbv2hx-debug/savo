import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RECURRENCE_OPTIONS } from '@/lib/todoRecurrence';

/** Aushilfe schlägt eine Zuverdienst-Aufgabe vor — Manager entscheidet. */
export default function AufgabeVorschlagenDialog({ open, onOpenChange, onSubmit, isSaving }) {
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [recurrence, setRecurrence] = useState('keine');

    const reset = () => {
        setTitle('');
        setDescription('');
        setRecurrence('keine');
    };

    const handleSubmit = () => {
        if (!title.trim()) return;
        onSubmit({ title: title.trim(), description: description.trim(), recurrence });
        reset();
        onOpenChange(false);
    };

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next) reset(); onOpenChange(next); }}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Aufgabe vorschlagen</DialogTitle>
                    <DialogDescription>Der Vorschlag geht an die Manager und erscheint erst nach dem Annehmen in der Liste.</DialogDescription>
                </DialogHeader>

                <div className="space-y-3">
                    <div>
                        <label className="form-label">Titel</label>
                        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z. B. Zapfanlage reinigen" />
                    </div>
                    <div>
                        <label className="form-label">Beschreibung</label>
                        <Textarea
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Was ist zu tun?"
                            rows={3}
                        />
                    </div>
                    <div>
                        <label className="form-label">Rhythmus</label>
                        <Select value={recurrence} onValueChange={setRecurrence}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {RECURRENCE_OPTIONS.map(option => (
                                    <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Abbrechen</Button>
                    <Button onClick={handleSubmit} disabled={!title.trim() || isSaving}>
                        {isSaving ? 'Wird gesendet…' : 'Vorschlag senden'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}