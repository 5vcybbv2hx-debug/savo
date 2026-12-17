import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { AlertCircle, CheckCircle2, FileText, RefreshCw } from 'lucide-react';
import LegalSetupWizard from './LegalSetupWizard';
import { getMissingRequiredFields, getCompletionPercentage } from '@/lib/legalContent';
import { COMPANY_INFO_QUERY_KEY, loadCompanyInfoRecords } from '@/lib/companyInfo';
import { Link } from 'react-router-dom';

export default function LegalStatusPanel() {
  const [setupOpen, setSetupOpen] = useState(false);

  // Gleicher Loader wie im CompanyInfoEditor: wiederholt einmal, lädt bei leerer
  // Liste per id nach. Ein Fehler wird NICHT als "keine Angaben" interpretiert.
  const { data: records = [], isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: COMPANY_INFO_QUERY_KEY,
    queryFn: loadCompanyInfoRecords,
    retry: 0,
  });

  const companyInfo = records?.[0] || null;

  if (isLoading) {
    return (
      <Card className="bg-card border-border">
        <CardContent className="pt-6 text-center text-muted-foreground text-sm">
          Wird geladen...
        </CardContent>
      </Card>
    );
  }

  // Fehler ≠ keine Angaben — nur melden, wenn wirklich nichts geladen werden konnte.
  if (isError && !companyInfo) {
    return (
      <Card className="bg-card border-status-danger/40 bg-status-danger/5">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-status-danger" />
            <CardTitle className="text-base">Firmendaten konnten nicht geladen werden</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-status-danger break-words">
            Ursache: {error?.message || 'Unbekannter Fehler bei der Abfrage'}
          </p>
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 min-h-[36px]"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            {isFetching ? 'Lädt…' : 'Erneut laden'}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const missing = getMissingRequiredFields(companyInfo);
  const completion = getCompletionPercentage(companyInfo);
  const isIncomplete = missing.required.length > 0 || missing.recommended.length > 0;

  // Hide panel if legal info is complete
  if (!isIncomplete) {
    return null;
  }

  return (
    <>
      <Card className={`bg-card border-border ${isIncomplete ? 'border-status-warn/50 bg-status-warn/5' : 'border-status-ok/50 bg-status-ok/5'}`}>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            {isIncomplete ? (
              <AlertCircle className="w-5 h-5 text-status-warn" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-status-ok" />
            )}
            <CardTitle className="text-base">
              {isIncomplete ? 'Rechtliche Angaben unvollständig' : 'Rechtliche Angaben vollständig'}
            </CardTitle>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {/* Progress Bar */}
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Fortschritt</span>
              <span>{completion}%</span>
            </div>
            <Progress value={completion} className="h-2" />
          </div>

          {/* Fehlende Pflichtfelder */}
          {missing.required.length > 0 && (
            <div className="bg-status-danger/10 border border-status-danger/20 rounded-lg p-2.5 space-y-1">
              <p className="text-xs font-medium text-status-danger">Pflichtangaben fehlen:</p>
              <ul className="text-xs text-status-danger space-y-0.5">
                {missing.required.map(field => (
                  <li key={field} className="flex items-center gap-2">
                    <span>•</span>
                    <span>{fieldLabel(field)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Fehlende empfohlene Felder */}
          {missing.recommended.length > 0 && (
            <div className="bg-status-warn/10 border border-status-warn/20 rounded-lg p-2.5 space-y-1">
              <p className="text-xs font-medium text-status-warn">Empfohlene Angaben:</p>
              <ul className="text-xs text-status-warn space-y-0.5">
                {missing.recommended.map(field => (
                  <li key={field} className="flex items-center gap-2">
                    <span>•</span>
                    <span>{fieldLabel(field)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Current Info */}
          {companyInfo?.company_name && (
            <div className="bg-accent/50 rounded-lg p-2.5 text-xs text-muted-foreground space-y-0.5">
              <p><strong>Firmenname:</strong> {companyInfo.company_name}</p>
              {companyInfo.owner_name && <p><strong>Betreiber:</strong> {companyInfo.owner_name}</p>}
              {companyInfo.email && <p><strong>E-Mail:</strong> {companyInfo.email}</p>}
            </div>
          )}

          {/* Buttons */}
          <div className="flex flex-col gap-2 pt-2">
            <Button
              onClick={() => setSetupOpen(true)}
              size="sm"
              className="w-full gap-2"
            >
              <FileText className="w-4 h-4" />
              {companyInfo ? 'Angaben bearbeiten' : 'Angaben hinzufügen'}
            </Button>
            {companyInfo && (
              <Link to="/MyArea?tab=einstellungen" className="flex">
                <Button variant="outline" size="sm" className="w-full">
                  In Einstellungen anpassen
                </Button>
              </Link>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Setup Wizard */}
      <LegalSetupWizard
        open={setupOpen}
        onComplete={() => {
          setSetupOpen(false);
          refetch();
        }}
      />
    </>
  );
}

function fieldLabel(field) {
  const labels = {
    company_name: 'Firmenname',
    email: 'E-Mail',
    owner_name: 'Name des Betreibers',
    street: 'Straße',
    postal_code: 'Postleitzahl',
    city: 'Stadt',
    phone: 'Telefon',
  };
  return labels[field] || field;
}