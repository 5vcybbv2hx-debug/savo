import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * Restbetrag eines Gutscheins bar auszahlen.
 *
 * Serverseitige Sperre: nur Mitarbeiter mit dem Aktionsrecht
 * canRefundVouchers (oder Plattform-Admin) dürfen auszahlen.
 * Legt einen VoucherRedemption-Eintrag mit redemption_type
 * "barauszahlung" an und reduziert den Restwert des Gutscheins.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const voucherId = String(body.voucher_id || '').trim();
    const amount = Math.round(Number(body.amount) * 100) / 100;
    const reference = String(body.reference || '').trim();

    if (!voucherId) return Response.json({ error: 'voucher_id fehlt' }, { status: 400 });
    if (!Number.isFinite(amount) || amount <= 0) {
      return Response.json({ error: 'Betrag muss größer als 0 sein' }, { status: 400 });
    }
    if (!reference) {
      return Response.json({ error: 'Referenz/Notiz ist Pflicht' }, { status: 400 });
    }

    // ── Recht prüfen (canRefundVouchers) ─────────────────────────────────
    const employees = await base44.entities.Employee.filter({
      email: (user.email || '').toLowerCase().trim(),
    });
    const employee = (employees || []).find((e) => e.is_active !== false) || null;
    const stored = employee?.permissions?.canRefundVouchers;
    const allowed = user.role === 'admin'
      || (typeof stored === 'boolean' ? stored : employee?.role === 'Manager');
    if (!allowed) {
      return Response.json({ error: 'Keine Berechtigung für Barauszahlungen' }, { status: 403 });
    }

    // ── Gutschein prüfen ────────────────────────────────────────────────
    const voucher = await base44.entities.Voucher
      .get(voucherId)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!voucher) return Response.json({ error: 'Gutschein nicht gefunden' }, { status: 404 });
    if (voucher.status !== 'offen' && voucher.status !== 'teilweise_eingelöst') {
      return Response.json({ error: 'Gutschein ist nicht mehr aktiv' }, { status: 409 });
    }

    const remaining = Number(voucher.remaining_value || 0);
    if (amount > remaining + 0.005) {
      return Response.json({ error: 'Betrag übersteigt den Restwert' }, { status: 400 });
    }

    const paidOutBy = employee?.name || user.full_name || user.email || '';
    const now = new Date();

    const redemption = await base44.asServiceRole.entities.VoucherRedemption.create({
      voucher_id: voucher.id,
      redemption_date: now.toISOString().slice(0, 10),
      amount,
      redeemed_by_name: paidOutBy,
      reference,
      redemption_type: 'barauszahlung',
      paid_out_by_name: paidOutBy,
      cash_confirmed: true,
    });

    const newRemaining = Math.round((remaining - amount) * 100) / 100;
    const newStatus = newRemaining <= 0 ? 'eingelöst' : 'teilweise_eingelöst';
    await base44.asServiceRole.entities.Voucher.update(voucher.id, {
      remaining_value: newRemaining,
      status: newStatus,
    });

    return Response.json({ redemption, newRemaining, newStatus });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}