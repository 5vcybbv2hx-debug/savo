/**
 * dutyRecipient.ts — wer bekommt Meldungen, die an den Betreiber gehen.
 *
 * Pierre. Ist Pierre heute im Urlaub (VacationRequest, type „Urlaub",
 * status „genehmigt", Zeitraum umfasst heute), geht die Meldung an Marco.
 * Ist auch Marco im Urlaub, wieder an Pierre. Immer nur eine Person.
 */

import { berlinToday } from './pushPermissions.ts';

export const PIERRE_ID = '6956ee399bcc60ae02132395';
export const MARCO_ID = '695534ed911b0cd26dbbdbdd';

export async function isOnVacation(base44: any, employeeId: string) {
    const today = berlinToday();
    const list = await base44.asServiceRole.entities.VacationRequest.filter({
        employee_id: employeeId,
        type: 'Urlaub',
        status: 'genehmigt',
    });
    return (list || []).some((v: any) => {
        const start = String(v.start_date || '').slice(0, 10);
        const end = String(v.end_date || '').slice(0, 10);
        return start && end && start <= today && today <= end;
    });
}

export async function pickDutyRecipient(base44: any): Promise<string> {
    if (!(await isOnVacation(base44, PIERRE_ID))) return PIERRE_ID;
    if (!(await isOnVacation(base44, MARCO_ID))) return MARCO_ID;
    return PIERRE_ID;
}