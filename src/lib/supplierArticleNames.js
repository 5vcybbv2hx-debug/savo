/**
 * Lieferantenbezeichnung am Artikel merken.
 *
 * Weicht die Bezeichnung auf der Lieferantenrechnung vom eigenen Artikelnamen
 * ab, wird sie beim manuellen Zuordnen als `supplier_article_name` am passenden
 * Lieferanten nachgetragen — nur wenn dort noch nichts steht. Der Artikelname
 * bleibt überall führend; es wird nichts umbenannt, gelöscht oder bepreist.
 */
import { base44 } from '@/api/base44Client';
import { normalizeName } from '@/lib/receiptMeta';

export async function rememberSupplierArticleName(article, line, supplierName) {
    const supplier = String(supplierName ?? line?.supplier_name ?? '').trim();
    const label = String(line?.description || '').trim();
    if (!article?.id || !supplier || !label) return;
    if (normalizeName(label) === normalizeName(article.name)) return;

    const details = Array.isArray(article.supplier_details) ? article.supplier_details : [];
    const index = details.findIndex(entry => normalizeName(entry?.supplier_name) === normalizeName(supplier));

    if (index >= 0) {
        if (String(details[index]?.supplier_article_name || '').trim()) return;
        await base44.entities.Article.update(article.id, {
            supplier_details: details.map((entry, i) => (
                i === index ? { ...entry, supplier_article_name: label } : entry
            )),
        });
        return;
    }

    if (details.some(entry => normalizeName(entry?.supplier_article_name) === normalizeName(label))) return;
    await base44.entities.Article.update(article.id, {
        supplier_details: [...details, { supplier_name: supplier, supplier_article_name: label }],
    });
}