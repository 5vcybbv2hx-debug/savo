// Escaped beliebige Werte für den Einsatz in HTML-Strings (z. B. Druckfenster).
// Verhindert, dass aus Datenbankfeldern Markup oder Skripte ausgeführt werden.
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}