import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { notifyManagers } from '../../shared/notifyManagers.ts';
import { berlinDate } from '../../shared/berlinDate.ts';

const GROUP_1 = ["ClockEntry","Employee","EmployeePayroll","SalaryHistory","Shift","TimeEntry","VacationEntitlement","VacationRequest"];
const GROUP_2 = ["AccountingReceipt","BankAccount","BankTransaction","CashbookEntry","CreditorInvoice","DailyRevenue","DebitorInvoice","Liability","LiabilityPayment","Voucher","VoucherRedemption"];
const GROUP_3 = ["AccessLog","Area","Article","ArticleCategory","Budget","BusinessCalendarDay","CashBagCount","CashPouch","CleaningArea","CleaningReport","CleaningTask","ClosingSession","ClothingOrder","ClothingRound","CompanyInfo","Container","DefaultShiftRule","DeletionRequest","DeliveryNote","DisplaySlide","Document","EmployeeDocument","Event","EventIdea","Expense","ExternalJob","ExternalJobConsumption"];
const GROUP_4 = ["ExternalJobEquipment","ExternalJobLine","ExternalJobStaff","FahrplanPhase","FrictionEvent","Furniture","Incident","InventorySession","LiquidityActual","LiquidityBucket","LiquidityWeek","LocalEvent","Location","MaintenanceTask","MeetingProtocol","MenuItem","MonatsabschlussBuchhaltung","MonthlyClosing","NewsItem","Notification","NotificationSettings","OffenerPosten","Offer","OnboardingChecklistItem","OnboardingProgress","OnboardingTask","OpeningHours"];
const GROUP_5 = ["PayrollReportLog","PhotoCountSample","PosTagesumsatz","PriceHistory","ProvisionalShiftAccess","ProvisionalShiftRequest","QuickListItem","ReceiptLine","Recipe","RecurringExpense","RecurringExpenseOccurrence","Reservation","ReservationRequest","RestockItem","RevenueBlock","RolePreset","Room","RundgangSession","SalesDataItem","SalesReport","SeatingLayout","ShiftNotifyWindow","ShiftRequirement","ShiftSwapBid","ShiftSwapRequest","ShiftType","ShoppingList"];
const GROUP_6 = ["ShortNameHistory","SlotBaseline","StationArea","StationAssignment","Stationsplan","StorageAssignment","StorageItem","StorageLocation","StorageSlot","Supplier","Table","TeamMeetingRSVP","TeamMeetingSchedule","TeamMeetingTopic","TeamNote","TipDistribution","TodoCategory","TodoItem","UnavailabilityRequest","UserConsent","Wastage","WastageTemplate","WeeklySpecial","WeeklySpecialItem","WorkTimeModel","WusaOrder","WusaRequest"];

const GROUPS = { 1: GROUP_1, 2: GROUP_2, 3: GROUP_3, 4: GROUP_4, 5: GROUP_5, 6: GROUP_6 };

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const group = Number(body.group);
    if (!GROUPS[group]) return Response.json({ error: 'group muss 1 bis 6 sein' }, { status: 400 });

    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));

    if (user) {
      if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });
    } else {
      const since = new Date(Date.now() - 20 * 3600 * 1000).toISOString();
      const logs = await base44.asServiceRole.entities.BackupLog.filter({ group, status: 'ok' });
      const recent = (logs || []).some((l) => String(l.created_date || '') >= since);
      if (recent) return Response.json({ error: 'Gruppe ' + group + ' wurde in den letzten 20 Stunden bereits gesichert' }, { status: 403 });
    }

    const date = berlinDate();
    const runId = date + '-G' + group + '-' + Date.now();
    const names = GROUPS[group];
    let ok = 0;
    let failed = 0;

    for (const name of names) {
      try {
        const all = [];
        let skip = 0;
        while (true) {
          const page = await base44.asServiceRole.entities[name].list('-created_date', 500, skip);
          const rows = Array.isArray(page) ? page : (page && page.items) || [];
          if (!rows.length) break;
          all.push(...rows);
          skip += rows.length;
          if (rows.length < 500) break;
        }

        const blob = new Blob([JSON.stringify(all, null, 1)], { type: 'application/json' });
        const fileSize = blob.size;
        const file = new File([blob], date + '_' + name + '.json', { type: 'application/json' });
        let upload;
        try {
          upload = await base44.asServiceRole.integrations.Core.UploadPrivateFile({ file, path: 'backup/' + date });
        } catch (e1) {
          upload = await base44.asServiceRole.integrations.Core.UploadPrivateFile({ file });
        }
        const fileUri = (upload && (upload.file_uri || upload.file_url)) || '';

        await base44.asServiceRole.entities.BackupLog.create({
          backup_date: date, group, entity_name: name, status: 'ok',
          record_count: all.length, file_uri: fileUri, file_size: fileSize, created_by_run: runId,
        });
        ok += 1;

        const prev = await base44.asServiceRole.entities.BackupLog.filter({ entity_name: name, status: 'ok' }, '-created_date', 20, 0);
        const previous = (prev || []).find((l) => String(l.created_date || '') < String(new Date().toISOString()).slice(0, 10));
        if (previous && Number(previous.record_count || 0) > 0 && all.length < 0.8 * Number(previous.record_count)) {
          await notifyManagers(base44, {
            priority: 'wichtig',
            title: 'Backup prüfen',
            message: 'Backup prüfen: ' + name + ', nur ' + all.length + ' von ' + previous.record_count + ' Datensätzen',
            route: '/Notifications',
          });
        }
      } catch (err) {
        failed += 1;
        await base44.asServiceRole.entities.BackupLog.create({
          backup_date: date, group, entity_name: name, status: 'fehler',
          record_count: 0, error: String((err && err.message) || err), created_by_run: runId,
        }).catch(() => {});
        await notifyManagers(base44, {
          priority: 'wichtig',
          title: 'Backup prüfen',
          message: 'Backup prüfen: ' + name + ', ' + String((err && err.message) || err),
          route: '/Notifications',
        }).catch(() => {});
      }
    }

    return Response.json({ group, entities: names.length, ok, failed });
  } catch (error) {
    return Response.json({ error: 'Backup fehlgeschlagen' }, { status: 500 });
  }
});