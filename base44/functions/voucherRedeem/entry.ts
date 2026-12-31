import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const voucherId = String(body.voucher_id || '').trim();
    const amount = Math.round(Number(body.amount) * 100) / 100;
    const reference = String(body.reference || '').trim();
    const redeemedByInput = String(body.redeemed_by || '').trim();

    if (!voucherId) return Response.json({ error: 'voucher_id fehlt' }, { status: 400 });
    if (!Number.isFinite(amount) || amount <= 0) return Response.json({ error: 'Betrag muss groesser als 0 sein' }, { status: 400 });

    const employees = await base44.asServiceRole.entities.Employee.filter({ email: (user.email || '').toLowerCase().trim() });
    const employee = (employees || []).find((e) => e.is_active !== false) || null;
    if (!employee && user.role !== 'admin') return Response.json({ error: 'Keine Berechtigung' }, { status: 403 });

    const voucher = await base44.asServiceRole.entities.Voucher.get(voucherId).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!voucher) return Response.json({ error: 'Gutschein nicht gefunden' }, { status: 404 });
    if (voucher.status !== 'offen' && voucher.status !== 'teilweise_eingelöst') return Response.json({ error: 'Gutschein ist nicht mehr aktiv' }, { status: 409 });

    const remaining = Math.round(Number(voucher.remaining_value || 0) * 100) / 100;
    if (amount > remaining) return Response.json({ error: 'Betrag uebersteigt den Restwert' }, { status: 400 });

    const expectedRemaining = Math.round((remaining - amount) * 100) / 100;
    const expectedStatus = expectedRemaining <= 0 ? 'eingelöst' : 'teilweise_eingelöst';

    await base44.asServiceRole.entities.Voucher.update(voucher.id, { remaining_value: expectedRemaining, status: expectedStatus });
    const check = await base44.asServiceRole.entities.Voucher.get(voucher.id);
    if (Math.round(Number(check && check.remaining_value) * 100) / 100 !== expectedRemaining) return Response.json({ error: 'Restwert konnte nicht gespeichert werden' }, { status: 409 });

    let redemption;
    try {
      redemption = await base44.asServiceRole.entities.VoucherRedemption.create({
        voucher_id: voucher.id,
        redemption_date: new Date().toISOString().slice(0, 10),
        amount,
        redeemed_by_name: (employee && employee.name) || redeemedByInput || user.full_name || user.email || '',
        reference: reference || null,
        redemption_type: 'einloesung',
      });
    } catch (err) {
      await base44.asServiceRole.entities.Voucher.update(voucher.id, { remaining_value: remaining, status: voucher.status }).catch(() => {});
      return Response.json({ error: 'Einloesung konnte nicht gespeichert werden' }, { status: 500 });
    }

    return Response.json({ redemption, newRemaining: expectedRemaining, newStatus: expectedStatus });
  } catch (error) {
    return Response.json({ error: 'Einloesung fehlgeschlagen' }, { status: 500 });
  }
}