/**
 * TeamNotesSheet — Notizen vom Chef als Sheet von unten (Heute-Zeile "Notizen").
 */
import React, { useState } from 'react';
import { Newspaper } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import TeamNotesList from '@/components/news/TeamNotesList';
import { NewsEditor } from '@/components/dashboard/NewsPanel';

export default function TeamNotesSheet({ open, onOpenChange, isManager, currentUser }) {
    const [editorOpen, setEditorOpen] = useState(false);
    const [editItem, setEditItem] = useState(null);

    const handleCreate = () => { setEditItem(null); setEditorOpen(true); };
    const handleEdit = (item) => { setEditItem(item); setEditorOpen(true); };

    return (
        <>
            <Sheet open={open} onOpenChange={onOpenChange}>
                <SheetContent side="bottom" className="rounded-t-2xl max-h-[85vh] flex flex-col">
                    <SheetHeader className="border-b border-border pb-3">
                        <SheetTitle className="text-foreground flex items-center gap-2">
                            <Newspaper className="w-4 h-4 text-primary" />
                            Notizen vom Chef
                        </SheetTitle>
                        <p className="text-xs text-muted-foreground">
                            Infos und Aufgaben aus dem Team
                        </p>
                    </SheetHeader>
                    <div className="overflow-y-auto px-4 py-3">
                        <TeamNotesList
                            isManager={isManager}
                            currentUser={currentUser}
                            onEdit={isManager ? handleEdit : undefined}
                            onCreate={isManager ? handleCreate : undefined}
                        />
                    </div>
                </SheetContent>
            </Sheet>

            <NewsEditor
                key={editItem?.id || 'new'}
                open={editorOpen}
                onClose={() => { setEditorOpen(false); setEditItem(null); }}
                editItem={editItem}
                currentUser={currentUser}
            />
        </>
    );
}