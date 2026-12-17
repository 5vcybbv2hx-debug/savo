import React, { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { usePermissions } from '@/components/auth/usePermissions';
import { downloadAuskunftPdf } from '@/lib/auskunftPdf';
import { FileDown, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

/**
 * Auskunft nach Art. 15 DSGVO als PDF.
 * Jeder Nutzer zieht die eigenen Daten; Admins zusätzlich für einzelne Mitarbeiter.
 */
export default function AuskunftCard() {
  const permissions = usePermissions();
  const [busy, setBusy] = useState(false);
  const [employeeId, setEmployeeId] = useState('');

  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: async () => {
      const page = await base44.entities.Employee.filter({}, { sort: 'name', limit: 200 });
      return page?.items || [];
    },
    enabled: permissions.isAdmin,
  });

  const loadReport = async (forEmployeeId) => {
    setBusy(true);
    try {
      const response = await base44.functions.invoke('getDataAccessReport', forEmployeeId ? { employee_id: forEmployeeId } : {});
      if (response?.data?.error) throw new Error(response.data.error);
      downloadAuskunftPdf(response.data);
      toast.success('Auskunft als PDF erstellt');
    } catch (error) {
      toast.error(error?.response?.data?.error || error.message || 'PDF konnte nicht erstellt werden');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">📄 Auskunft als PDF (Art. 15 DSGVO)</CardTitle>
        <CardDescription>
          Stammdaten, Zeiteinträge, Schichten, Urlaube, Einwilligungen und Dokumentenliste — mit Kopf, Stand-Datum und Seitenzahlen.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button onClick={() => loadReport(null)} disabled={busy} variant="outline" className="w-full h-10">
          {busy ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Wird erstellt...
            </>
          ) : (
            <>
              <FileDown className="w-4 h-4 mr-2" />
              Meine Daten als PDF
            </>
          )}
        </Button>

        {permissions.isAdmin && (
          <div className="space-y-2 pt-3 border-t border-border">
            <p className="text-xs text-muted-foreground">Als Admin zusätzlich für eine andere Person:</p>
            <Select value={employeeId} onValueChange={setEmployeeId}>
              <SelectTrigger className="h-10">
                <SelectValue placeholder="Mitarbeiter wählen..." />
              </SelectTrigger>
              <SelectContent>
                {employees.map((employee) => (
                  <SelectItem key={employee.id} value={employee.id}>
                    {employee.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              onClick={() => loadReport(employeeId)}
              disabled={!employeeId || busy}
              variant="outline"
              className="w-full h-10"
            >
              <FileDown className="w-4 h-4 mr-2" />
              Auskunft für Mitarbeiter
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}