import React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';

/** Manager-Auswahl: wer aktuell den Zuverdienst macht (CompanyInfo.zuverdienst_employee_id). */
export default function ZuverdienstPersonPicker({ companyInfo, employees, assignedEmployeeId }) {
    const queryClient = useQueryClient();

    const save = useMutation({
        mutationFn: (employeeId) => base44.entities.CompanyInfo.update(companyInfo.id, { zuverdienst_employee_id: employeeId }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['company-info'] });
            toast.success('Gilt ab sofort');
        },
    });

    const currentName = employees.find(e => e.id === assignedEmployeeId)?.name;

    return (
        <div className="rounded-xl border border-border bg-card p-3">
            <p className="text-[13.5px] font-medium text-foreground tracking-tight">
                Zuverdienst: {currentName || 'niemand'}
            </p>
            <Select
                value={assignedEmployeeId || 'none'}
                onValueChange={(value) => save.mutate(value === 'none' ? '' : value)}
                disabled={!companyInfo || save.isPending}
            >
                <SelectTrigger className="mt-2"><SelectValue placeholder="niemand" /></SelectTrigger>
                <SelectContent>
                    <SelectItem value="none">niemand</SelectItem>
                    {employees.map(employee => (
                        <SelectItem key={employee.id} value={employee.id}>{employee.name}</SelectItem>
                    ))}
                </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground mt-1.5">
                Nur diese Person und Manager sehen die Zuverdienst-Seite.
            </p>
        </div>
    );
}