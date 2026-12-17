/**
 * Einzige Quelle für Löschfristen der App.
 *
 * Wichtig: Diese Datei beschreibt nur die Fristen. Es gibt KEINE automatische
 * Löschung — die Löschung erfolgt nach Fristablauf manuell, gesetzliche
 * Aufbewahrungspflichten gehen vor.
 *
 * months = Aufbewahrungsdauer in Monaten.
 */
export const RETENTION_POLICY = [
  {
    label: 'Zeiterfassung und Lohn',
    months: 120,
    legalBasis: '§ 147 AO, § 257 HGB',
    reason: 'Lohn- und Arbeitszeitunterlagen sind steuer- und handelsrechtlich zehn Jahre aufzubewahren.',
  },
  {
    label: 'Belege und Kassenbuch',
    months: 120,
    legalBasis: '§ 147 AO',
    reason: 'Buchungsbelege und Kassenbuch bleiben zehn Jahre nachvollziehbar.',
  },
  {
    label: 'Bewerbungsunterlagen',
    months: 6,
    legalBasis: '§ 15 AGG',
    reason: 'Sechs Monate nach Absage, solange Bewerber Ansprüche nach dem AGG geltend machen können.',
  },
  {
    label: 'Krankmeldungen und AU',
    months: 48,
    legalBasis: 'Nachweispflicht Entgeltfortzahlung',
    reason: 'Nachweis der Arbeitsunfähigkeit für die Entgeltfortzahlung im Krankheitsfall.',
  },
  {
    label: 'Zugriffs- und Audit-Logs',
    months: 12,
    legalBasis: 'Zweckbindung, Art. 5 DSGVO',
    reason: 'Nachvollziehbarkeit von Zugriffen — länger als ein Jahr ist dafür nicht erforderlich.',
  },
  {
    label: 'Chat-Notizen und interne Notizen',
    months: 24,
    legalBasis: 'Zweckbindung, Art. 5 DSGVO',
    reason: 'Betriebliche Notizen verlieren nach zwei Jahren ihren Zweck.',
  },
  {
    label: 'Reservierungen und Gutscheine',
    months: 24,
    legalBasis: '§ 147 AO',
    reason: 'Zwei Jahre nach Einlösung, danach ist kein Zweck mehr erkennbar.',
  },
  {
    label: 'Schichtpläne',
    months: 24,
    legalBasis: '§ 16 ArbZG',
    reason: 'Nachweis der Arbeitszeitgestaltung; danach nicht mehr erforderlich.',
  },
];

/** Eintrag zu einem Label (oder null, wenn unbekannt). */
export function getRetention(label) {
  return RETENTION_POLICY.find((entry) => entry.label === label) || null;
}

/** 120 → "10 Jahre", 24 → "2 Jahre", 12 → "12 Monate", 6 → "6 Monate". */
export function formatRetentionPeriod(months) {
  if (!Number.isFinite(months) || months <= 0) return '—';
  if (months >= 24 && months % 12 === 0) {
    const years = months / 12;
    return years === 1 ? '1 Jahr' : `${years} Jahre`;
  }
  return months === 1 ? '1 Monat' : `${months} Monate`;
}