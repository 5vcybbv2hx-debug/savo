import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Link2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { toast } from 'sonner';

/**
 * Manager-Werkzeug: verknüpft Mitarbeiterdatensätze dauerhaft mit einem
 * Login-Konto (Employee.user_id). Angeboten werden nur aktive Mitarbeiter
 * ohne Verknüpfung.
 */
export default function EmployeeLinkManager() {
    const queryClient = useQueryClient();
    const [drafts, setDrafts] = useState({});

    const { data: employees = [], isLoading } = useQuery({
        queryKey: ['employees'],
        queryFn: () => base44.entities.Employee.filter({ is_active: true }),
        staleTime: 120_000,
    });

    // App-Nutzer nur als Vorschlagsliste (für Nicht-Admins gesperrt)
    const { data: appUsers = [] } = useQuery({
        queryKey: ['app-users-for-linking'],
        queryFn: async () => {
            try { return await base44.entities.User.list(); } catch { return []; }
        },
        staleTime: 300_000,
    });

    const unlinked = useMemo(() => employees.filter(e => !e.user_id), [employees]);

    const linkMutation = useMutation({
        mutationFn: async ({ employeeId, email }) => {
            const res = await base44.functions.invoke('linkEmployeeAccount', { employee_id: employeeId, email });
            if (res.data?.error) throw new Error(res.data.error);
            return res.data;
        },
        onSuccess: (_data, variables) => {
            setDrafts(d => { const next = { ...d }; delete next[variables.employeeId]; return next; });
            queryClient.invalidateQueries({ queryKey: ['employees'] });
            queryClient.invalidateQueries({ queryKey: ['current-employee'] });
            toast.success('Konto verknüpft');
        },
        onError: (error) => {
            const detail = error?.response?.data?.error || error?.message;
            toast.error(`Verknüpfen fehlgeschlagen${detail ? `: ${detail}` : ''}`);
        },
    });

    if (isLoading || unlinked.length === 0) return null;

    return (
        <Card className="p-4 space-y-3">
            <div className="flex items-start gap-2.5">
                <Link2 className="w-4 h-4 text-status-warn shrink-0 mt-0.5" />
                <div>
                    <p className="text-sm font-semibold text-foreground">
                        {unlinked.length} Mitarbeiter ohne Login-Verknüpfung
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                        Login-Adresse eintragen und speichern — danach sind Teamsitzung, Schichten und Zeiterfassung dauerhaft zugeordnet.
                    </p>
                </div>
            </div>

            <div className="space-y-2">
                {unlinked.map(emp => {
                    const value = drafts[emp.id] ?? '';
                    const isSaving = linkMutation.isPending && linkMutation.variables?.employeeId === emp.id;
                    return (
                        <div key={emp.id} className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl bg-surface p-2.5">
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-foreground truncate">{emp.name}</p>
                                <p className="text-[11px] text-muted-foreground truncate">
                                    {emp.role}{emp.email ? ` · ${emp.email}` : ''}
                                </p>
                            </div>
                            <Input
                                value={value}
                                onChange={e => setDrafts(d => ({ ...d, [emp.id]: e.target.value }))}
                                placeholder="Login-Adresse"
                                list={`link-users-${emp.id}`}
                                className="h-9 sm:w-64"
                                inputMode="email"
                            />
                            <datalist id={`link-users-${emp.id}`}>
                                {appUsers.map(u => (
                                    <option key={u.id} value={u.email}>{u.full_name || u.email}</option>
                                ))}
                            </datalist>
                            <Button
                                size="sm"
                                className="h-9 gap-1.5 shrink-0"
                                disabled={!value.trim() || isSaving}
                                onClick={() => linkMutation.mutate({ employeeId: emp.id, email: value.trim() })}
                            >
                                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
                                Verknüpfen
                            </Button>
                        </div>
                    );
                })}
            </div>
        </Card>
    );
}