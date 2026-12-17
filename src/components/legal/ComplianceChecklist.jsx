import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CheckCircle2, AlertCircle, Clock, Info } from 'lucide-react';

/**
 * Feste Liste — bewusst hier im Code gepflegt und NICHT aus den Daten berechnet.
 * Änderungen am Datenschutz-Setup müssen deshalb auch hier nachgezogen werden.
 */
const OPEN_ITEMS = [
  { name: 'Fine-Grained Permissions', note: 'Module-spezifische Rollen' },
  { name: 'PDF Export', note: 'Persondaten als PDF' },
];

const PARTIAL_ITEMS = [
  { name: 'Row-Level Security (RLS) für Employee', note: 'checkEmployeeAccess ist in EmployeeProfile verdrahtet; Lohnfelder liegen weiter in der Entity' },
  { name: 'Audit-Log Entity', note: 'AccessLog schreibt Ansehen/Hochladen/Löschen von Dokumenten — nicht alle Module' },
  { name: 'PrivacyCenter (Datenrechte)', note: 'Auskunft (JSON + PDF) und Löschantrag ja; Einschränkung und Übertragbarkeit nicht automatisiert' },
];

const DONE_ITEMS = [
  { name: 'Impressum-Seite' },
  { name: 'Datenschutzerklärung' },
  { name: 'Zustimmungs-Dialog' },
  { name: 'Zustimmungs-Versionierung' },
  { name: 'Einwilligungs-Bestätigung beim Login' },
  { name: 'AGB-Seite' },
  { name: 'RLS für EmployeeDocument', note: 'Lesen für angemeldete Nutzer, Löschen nur Admin; Ausgabe nur als signierte URL' },
  { name: 'Audit-Logging Integration', note: 'Ansehen, Hochladen und Löschen schreiben Akteur, Aktion, Dokument- und Mitarbeiter-ID, Zeitpunkt und IP' },
  { name: 'Document Access Control', note: 'Signierte URL mit 5 Minuten Gültigkeit, höchstens 20 Downloads pro Nutzer und Stunde' },
  { name: 'Retention Policies', note: 'Fristen zentral in src/lib/retentionPolicy.js — Karte „Löschfristen" auf der Recht-Seite' },
  { name: 'Data Minimization Audit', note: 'Prüfliste der Formulare — Karte „Datenminimierung" auf der Recht-Seite' },
];

const ComplianceChecklist = () => {
  return (
    <div className="space-y-4">
      {/* Hinweis: feste Liste im Code */}
      <Card className="bg-card border-border">
        <CardContent className="pt-4 pb-4 flex items-start gap-2.5">
          <Info className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
          <p className="text-xs text-muted-foreground leading-relaxed">
            Diese Checkliste ist fest im Code hinterlegt und wird nicht aus den Daten berechnet.
            Sie zeigt den Stand der Datenschutz-Umsetzung, nicht den Inhalt der Firmendaten.
          </p>
        </CardContent>
      </Card>

      {/* Offen — bewusst zuerst und mit Anzahl */}
      <Card className="bg-status-danger/5 border-status-danger/30">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-status-danger" />
            Offen — {OPEN_ITEMS.length} Punkte fehlen
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {OPEN_ITEMS.map((item) => (
              <div key={item.name} className="flex items-start gap-3 p-2 rounded bg-status-danger/10">
                <AlertCircle className="w-4 h-4 text-status-danger shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground">{item.name}</p>
                  {item.note && (
                    <p className="text-xs text-muted-foreground mt-0.5">{item.note}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Teilweise */}
      {PARTIAL_ITEMS.length > 0 && (
        <Card className="bg-card border-status-warn/30">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Clock className="w-4 h-4 text-status-warn" />
              Teilweise ({PARTIAL_ITEMS.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {PARTIAL_ITEMS.map((item) => (
                <div key={item.name} className="flex items-start gap-3 p-2 rounded hover:bg-accent/50 transition-colors">
                  <Clock className="w-4 h-4 text-status-warn shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground">{item.name}</p>
                    {item.note && (
                      <p className="text-xs text-muted-foreground mt-0.5">{item.note}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Erledigt */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-status-ok" />
            Erledigt ({DONE_ITEMS.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-1.5">
            {DONE_ITEMS.map((item) => (
              <div key={item.name} className="flex items-start gap-3 p-2 rounded hover:bg-accent/50 transition-colors">
                <CheckCircle2 className="w-4 h-4 text-status-ok shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-muted-foreground">{item.name}</p>
                  {item.note && (
                    <p className="text-xs text-muted-foreground/80 mt-0.5">{item.note}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Quick Stats */}
      <Card className="bg-gradient-to-br from-status-ok/10 to-status-ok/10 border-status-ok/20">
        <CardContent className="pt-6">
          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <p className="text-2xl font-bold text-status-ok">{DONE_ITEMS.length}</p>
              <p className="text-xs text-muted-foreground">Erledigt</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-status-warn">{PARTIAL_ITEMS.length}</p>
              <p className="text-xs text-muted-foreground">Teilweise</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-status-danger">{OPEN_ITEMS.length}</p>
              <p className="text-xs text-muted-foreground">Offen</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default ComplianceChecklist;