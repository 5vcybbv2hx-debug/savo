/**
 * TeamNotes — Notizen vom Chef vollflächig (gleiche Liste wie das Sheet auf "Heute").
 */
import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePermissions } from '@/components/auth/usePermissions';
import { STALE } from '@/lib/queryUtils';
import TeamNotesList from '@/components/news/TeamNotesList';
import { NewsEditor } from '@/components/dashboard/NewsPanel';

export default function TeamNotes() {
    const permissions = usePermissions();
    const isManager = permissions.isManager;
    const [editorOpen, setEditorOpen] = useState(false);
    const [editItem, setEditItem] = useState(null);

    const { data: user } = useQuery({
        queryKey: ['user'],
        queryFn: () => base44.auth.me(),
        staleTime: STALE.SLOW,
    });

    const handleCreate = () => { setEditItem(null); setEditorOpen(true); };
    const handleEdit = (item) => { setEditItem(item); setEditorOpen(true); };

    return (
        <div className="max-w-3xl mx-auto px-3 py-3 space-y-4">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Notizen vom Chef</h1>
                    <p className="page-subtitle">Infos und Aufgaben aus dem Team</p>
                </div>
                {isManager && (
                    <Button onClick={handleCreate} className="h-9 gap-1.5 shrink-0">
                        <Plus className="w-4 h-4" />Neu
                    </Button>
                )}
            </div>

            <TeamNotesList
                isManager={isManager}
                currentUser={user}
                onEdit={isManager ? handleEdit : undefined}
                onCreate={isManager ? handleCreate : undefined}
            />

            <NewsEditor
                key={editItem?.id || 'new'}
                open={editorOpen}
                onClose={() => { setEditorOpen(false); setEditItem(null); }}
                editItem={editItem}
                currentUser={user}
            />
        </div>
    );
}