import { jsPDF } from 'jspdf';

/**
 * Auskunfts-PDF nach Art. 15 DSGVO.
 * Aufbau: Kopf mit Betrieb und Stand-Datum, nummerierte Abschnitte,
 * Seitenzahlen im Fuß. Daten kommen aus der Funktion getDataAccessReport.
 */
const MARGIN = 16;
const ACCENT = [0, 153, 219];
const INK = [17, 29, 44];
const MUTED = [95, 107, 119];
const LABEL_W = 46;

const fmtDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('de-DE');
};

const fmtDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return `${date.toLocaleDateString('de-DE')} ${date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
};

const num = (value) => (value === null || value === undefined || value === '' ? '—' : String(value));

export function buildAuskunftPdf(report) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const maxW = pageW - MARGIN * 2;
  let y = MARGIN;

  const ensure = (space) => {
    if (y + space > pageH - MARGIN - 8) {
      doc.addPage();
      y = MARGIN;
    }
  };

  const section = (title) => {
    ensure(18);
    y += 3;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...INK);
    doc.text(title, MARGIN, y);
    y += 1.8;
    doc.setDrawColor(...ACCENT);
    doc.setLineWidth(0.5);
    doc.line(MARGIN, y, MARGIN + 24, y);
    y += 5;
  };

  const row = (label, value) => {
    const text = doc.splitTextToSize(num(value), maxW - LABEL_W);
    ensure(text.length * 4.6 + 2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text(label, MARGIN, y);
    doc.setTextColor(...INK);
    doc.text(text, MARGIN + LABEL_W, y);
    y += text.length * 4.6 + 1;
  };

  const entry = (main, sub) => {
    const mainLines = doc.splitTextToSize(main, maxW);
    ensure(mainLines.length * 4.4 + (sub ? 9 : 5));
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...INK);
    doc.text(mainLines, MARGIN, y);
    y += mainLines.length * 4.4;
    if (sub) {
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      doc.text(doc.splitTextToSize(sub, maxW), MARGIN, y);
      y += 4.2;
    }
    y += 1.4;
  };

  const emptyNote = (text) => {
    ensure(8);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text(text, MARGIN, y);
    y += 6;
  };

  // ── Kopf ────────────────────────────────────────────────────────────────
  const company = report?.company || {};
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...INK);
  doc.text(company.company_name || 'Auskunft', MARGIN, y + 2);

  const addressParts = [company.street, [company.postal_code, company.city].filter(Boolean).join(' ')].filter(Boolean);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  if (addressParts.length) doc.text(addressParts.join(' · '), MARGIN, y + 7.5);

  doc.setFontSize(8);
  doc.text(`Stand: ${fmtDate(report?.generated_at)}`, pageW - MARGIN, y + 2, { align: 'right' });
  doc.text('Art. 15 DSGVO', pageW - MARGIN, y + 7.5, { align: 'right' });

  y += 13;
  doc.setDrawColor(...ACCENT);
  doc.setLineWidth(0.8);
  doc.line(MARGIN, y, pageW - MARGIN, y);
  y += 9;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...INK);
  doc.text('Auskunft über gespeicherte Daten', MARGIN, y);
  y += 7;

  const subject = report?.subject || {};
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(
    doc.splitTextToSize(
      `Betroffene Person: ${subject.name || '—'} · ${subject.email || '—'}`,
      maxW,
    ),
    MARGIN,
    y,
  );
  y += 9;

  // ── Stammdaten ──────────────────────────────────────────────────────────
  section('1. Stammdaten');
  const employeeRows = report?.employee || [];
  if (employeeRows.length === 0) {
    emptyNote('Kein Personaleintrag hinterlegt.');
  } else {
    employeeRows.forEach(({ label, value }) => row(label, value));
  }
  row('Konto angelegt', fmtDate(subject.account_created));

  // ── Zeiteinträge ────────────────────────────────────────────────────────
  section(`2. Zeiteinträge (${(report?.time_entries || []).length})`);
  if (!report?.time_entries?.length) {
    emptyNote('Keine Zeiteinträge gespeichert.');
  } else {
    report.time_entries.forEach((e) => {
      entry(
        `${fmtDate(e.date)} · ${e.start_time || '—'}–${e.end_time || '—'} · ${num(e.total_hours)} h`,
        [e.status, e.break_minutes ? `${e.break_minutes} Min Pause` : null, e.notes || null]
          .filter(Boolean)
          .join(' · '),
      );
    });
  }

  // ── Schichten ───────────────────────────────────────────────────────────
  section(`3. Schichten (${(report?.shifts || []).length})`);
  if (!report?.shifts?.length) {
    emptyNote('Keine Schichten gespeichert.');
  } else {
    report.shifts.forEach((s) => {
      entry(
        `${fmtDate(s.date)} · ${s.start_time || '—'}–${s.end_time || '—'}`,
        [s.shift_type, s.status].filter(Boolean).join(' · '),
      );
    });
  }

  // ── Urlaube ─────────────────────────────────────────────────────────────
  section(`4. Urlaub und Abwesenheiten (${(report?.vacations || []).length})`);
  if (!report?.vacations?.length) {
    emptyNote('Keine Anträge gespeichert.');
  } else {
    report.vacations.forEach((v) => {
      entry(
        `${fmtDate(v.start_date)} – ${fmtDate(v.end_date)} · ${num(v.days)} Tage`,
        [v.type, v.status, v.notes || null].filter(Boolean).join(' · '),
      );
    });
  }

  // ── Einwilligungen ──────────────────────────────────────────────────────
  section(`5. Einwilligungen (${(report?.consents || []).length})`);
  if (!report?.consents?.length) {
    emptyNote('Keine Einwilligungen gespeichert.');
  } else {
    report.consents.forEach((c) => {
      entry(`${c.type} · Version ${num(c.version)}`, `Zugestimmt am ${fmtDateTime(c.date)}`);
    });
  }

  // ── Dokumente ───────────────────────────────────────────────────────────
  section(`6. Dokumente (${(report?.documents || []).length})`);
  if (!report?.documents?.length) {
    emptyNote('Keine Dokumente gespeichert.');
  } else {
    report.documents.forEach((d) => {
      entry(
        `${d.name || 'Dokument'} · ${d.type || 'Sonstiges'}`,
        `Hochgeladen ${fmtDate(d.created_date)}${d.uploaded_by ? ` von ${d.uploaded_by}` : ''}`,
      );
    });
  }

  // ── Fuß mit Seitenzahlen ────────────────────────────────────────────────
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(230, 236, 240);
    doc.setLineWidth(0.3);
    doc.line(MARGIN, pageH - MARGIN + 2, pageW - MARGIN, pageH - MARGIN + 2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(company.company_name || 'Auskunft Art. 15 DSGVO', MARGIN, pageH - MARGIN + 6);
    doc.text(`Seite ${page} von ${pages}`, pageW - MARGIN, pageH - MARGIN + 6, { align: 'right' });
  }

  return doc;
}

export function downloadAuskunftPdf(report) {
  const doc = buildAuskunftPdf(report);
  const name = String(report?.subject?.name || 'Auskunft').replace(/[^\w\-]+/g, '_');
  doc.save(`Auskunft_Art15_${name}_${new Date().toISOString().slice(0, 10)}.pdf`);
}