/**
 * Prüfliste zur Datenminimierung (Art. 5 Abs. 1 lit. c DSGVO).
 *
 * Reine Dokumentation des Ist-Stands: je Formular die erhobenen Felder und ob
 * sie für den Zweck gebraucht werden. Nicht gebrauchte Felder sind als
 * `optional: true` markiert — es wird nichts gelöscht und kein Datensatz
 * verändert.
 *
 * status: 'geprüft' = Felder reichen so, 'gekürzt' = mindestens ein Feld wurde
 * als optional markiert.
 */
export const DATA_MINIMIZATION_AUDIT = [
  {
    form: 'Zeiteintrag',
    entity: 'TimeEntry',
    status: 'geprüft',
    fields: [
      { name: 'Datum, Beginn, Ende', optional: false },
      { name: 'Pausenzeit', optional: false },
      { name: 'Notiz', optional: true },
      { name: 'Aufgaben-Verknüpfung', optional: true },
    ],
  },
  {
    form: 'Urlaubsantrag',
    entity: 'VacationRequest',
    status: 'geprüft',
    fields: [
      { name: 'Zeitraum', optional: false },
      { name: 'Art (Urlaub, unbezahlt)', optional: false },
      { name: 'Anzahl Tage', optional: false },
      { name: 'Notiz', optional: true },
    ],
  },
  {
    form: 'Bewerbung',
    entity: 'EmployeeDocument',
    status: 'gekürzt',
    fields: [
      { name: 'Name', optional: false },
      { name: 'Dokumenttyp', optional: false },
      { name: 'Datei', optional: false },
      { name: 'Beschreibung', optional: true },
    ],
  },
  {
    form: 'Krankmeldung',
    entity: 'EmployeeDocument',
    status: 'gekürzt',
    fields: [
      { name: 'Zeitraum der AU', optional: false },
      { name: 'Nachweis (Datei)', optional: false },
      { name: 'Diagnose', optional: true },
      { name: 'Krankenkasse', optional: true },
    ],
  },
  {
    form: 'Vorfall',
    entity: 'Incident',
    status: 'gekürzt',
    fields: [
      { name: 'Art, Zeit, Ort', optional: false },
      { name: 'Schilderung, Maßnahmen', optional: false },
      { name: 'Zeugen, Krankenhaus', optional: true },
      { name: 'Fotos, Kamera-Zeitstempel', optional: true },
    ],
  },
  {
    form: 'Interne Notiz',
    entity: 'TeamNote',
    status: 'gekürzt',
    fields: [
      { name: 'Titel, Nachricht', optional: false },
      { name: 'Kategorie', optional: false },
      { name: 'Priorität, Anpinnen', optional: true },
      { name: 'Nur für Manager', optional: true },
    ],
  },
];