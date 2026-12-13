import { createClientFromRequest } from 'npm:@base44/sdk@0.8.6';

/**
 * Öffentliche Getränkekarte.
 *
 * WICHTIG: Diese Funktion ist ohne Login erreichbar. Sie darf ausschließlich
 * kuratierte, öffentliche Firmenfelder zurückgeben — niemals Bank-, Lohn-,
 * DATEV- oder Kalender-Daten (vgl. getPublicCompanyInfo).
 */
const PUBLIC_COMPANY_FIELDS = [
    'company_name', 'street', 'postal_code', 'city', 'country',
    'email', 'phone', 'website', 'description', 'opening_hours',
    'logo_url', 'legal_form', 'owner_name', 'is_small_business',
];

// Auch die Karte selbst enthält interne Felder (Einkaufspreis, Verknüpfungen,
// Ersteller) — öffentlich sind nur die Anzeige-Felder.
const PUBLIC_ITEM_FIELDS = [
    'id', 'name', 'category', 'subcategory', 'description', 'price', 'size',
    'allergens_list', 'additives', 'alcohol_content', 'image_url',
    'is_available', 'is_seasonal', 'is_special', 'order_position',
    'available_weekdays', 'is_sample',
];

function publicItem(item: any) {
    const out: Record<string, any> = {};
    for (const key of PUBLIC_ITEM_FIELDS) {
        const value = item[key];
        if (value !== undefined && value !== null) out[key] = value;
    }
    return out;
}

function publicCompany(company: any) {
    if (!company) return {};
    const out: Record<string, any> = {};
    for (const key of PUBLIC_COMPANY_FIELDS) {
        const value = company[key];
        if (value !== undefined && value !== null) out[key] = value;
    }
    return out;
}

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);

        const [items, companyList, specials] = await Promise.all([
            base44.asServiceRole.entities.MenuItem.filter({ is_available: true }, 'category', 1000),
            base44.asServiceRole.entities.CompanyInfo.list('created_date', 1),
            base44.asServiceRole.entities.WeeklySpecial.filter({ is_active: true }),
        ]);

        return Response.json({
            items: (items || []).map(publicItem),
            companyInfo: publicCompany(companyList?.[0]),
            specials: specials || [],
        });
    } catch (error) {
        console.error('getPublicMenu error:', error);
        return Response.json(
            { error: 'Failed to load public menu', items: [], companyInfo: {}, specials: [] },
            { status: 500 }
        );
    }
});