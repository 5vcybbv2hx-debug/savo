import React, { useState, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { usePermissions } from '@/components/auth/usePermissions';
import PermissionDenied from '@/components/auth/PermissionDenied';
import { Input } from '@/components/ui/input';
import { Upload, DollarSign, Users, Gift, Loader2, ChevronLeft, ChevronRight, CalendarDays, RefreshCw, CheckCircle2, TrendingDown, Info, Pencil, Check, X, ChevronDown, ChevronUp, ArrowDownToLine, MoreHorizontal, BookOpen } from 'lucide-react';
import { format, parseISO, addDays, subDays, subMonths, isToday, getDay } from 'date-fns';
import { Activity, History } from 'lucide-react';
import BusynessBackfill from '@/components/dailyanalysis/BusynessBackfill';
import { de } from 'date-fns/locale';
import PDFUploadModal from '@/components/dailyanalysis/PDFUploadModal.jsx';
import PosUmsatzVorbelegungCard from '@/components/dailyanalysis/PosUmsatzVorbelegungCard.jsx';
import VoucherPayoutHint from '@/components/dailyanalysis/VoucherPayoutHint.jsx';
import BestellberichtImport from '@/components/dailyanalysis/BestellberichtImport.jsx';
import StaffDrinkInvoiceCard from '@/components/dailyanalysis/StaffDrinkInvoiceCard.jsx';
import TipCalculator from '@/components/dailyanalysis/TipCalculator.jsx';
import { fetchUntilDateCovered } from '@/lib/adaptiveFetch';
import { splitEvenly, tipsOf } from '@/lib/tips';
import DailyRevenueList from '@/components/dailyanalysis/DailyRevenueList.jsx';
import InsightsPanel from '@/components/dailyanalysis/InsightsPanel.jsx';
import PeriodAnalysis from '@/components/dailyanalysis/PeriodAnalysis.jsx';
import { cn } from '@/lib/utils';
import { useFrictionFlow } from '@/lib/frictionLog';
import { getSchoolVacation } from '@/lib/schoolVacations';
import { rateForEntry } from '@/lib/rateHistory';
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';

const BUSYNESS_LABELS = { 1: 'Ruhig', 2: 'Entspannt', 3: 'Normal', 4: 'Lebhaft', 5: 'Stark' };

// An employee is "daily-paid" (Aushilfe) if their role is Aushilfe OR they have an hourly_rate but no monthly contract
const isDailyPaid = (employee) => {
    if (!employee) return false;
    return employee.role === 'Aushilfe' || (employee.hourly_rate > 0 && employee.contract_type === 'Minijob');
};

function KpiCard({ icon: Icon, label, value, sub, color = 'text-foreground', highlight = false, children }) {
    return (
        <Card className={cn('bg-card border-border', highlight && 'border-status-warn/50 bg-status-warn/5')}>
            <CardHeader className="pb-1 pt-4 px-4">
                <CardTitle className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wide">
                    {Icon && <Icon className="w-3.5 h-3.5" />}
                    {label}
                </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4">
                <div className={cn('text-2xl font-bold', color)}>{value}</div>
                {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
                {children}
            </CardContent>
        </Card>
    );
}

export default function DailyAnalysis() {
    const permissions = usePermissions();
    const [selectedDate, setSelectedDate] = useState(format(new Date(), 'yyyy-MM-dd'));
    const [uploadModalOpen, setUploadModalOpen] = useState(false);
    const [backfillOpen, setBackfillOpen] = useState(false);
    const [tipCalculatorOpen, setTipCalculatorOpen] = useState(false);
    const [reanalyzingAll, setReanalyzingAll] = useState(false);
    const [reanalyzeProgress, setReanalyzeProgress] = useState({ done: 0, total: 0, errors: [] });
    const [reanalyzeOpen, setReanalyzeOpen] = useState(false);
    const [viewMode, setViewMode] = useState('tag'); // 'tag' | 'week' | 'month' | 'quarter' | 'year'
    const [editingManual, setEditingManual] = useState(null); // 'daily' | 'fulltime' | null
    const [manualInput, setManualInput] = useState('');
    const [savingManual, setSavingManual] = useState(false);
    const queryClient = useQueryClient();
    // Reibungs-Log: Tagesabschluss von Öffnen bis Speichern (Ins Kassenbuch)
    const closingFlow = useFrictionFlow('tagesabschluss');

    // Z-Abschläge: kein festes Limit mehr — das Fenster wächst selbstständig mit
    // (fetchUntilDateCovered), damit auch ältere Tage geladen werden.
    const revenueHistoryFrom = useMemo(() => format(subMonths(new Date(), 24), 'yyyy-MM-dd'), []);
    const { data: dailyRevenues = [] } = useQuery({
        queryKey: ['daily-revenues'],
        queryFn: () => fetchUntilDateCovered(
            (limit) => base44.entities.DailyRevenue.list('-date', limit),
            revenueHistoryFrom,
            format(new Date(), 'yyyy-MM-dd')
        ),
        staleTime: 2 * 60 * 1000,
    });

    // Gewählter Tag zusätzlich direkt abrufen — der Datensatz ist damit auch dann da,
    // wenn er außerhalb des geladenen Fensters liegt.
    const { data: selectedDayRevenues = [] } = useQuery({
        queryKey: ['daily-revenues', 'day', selectedDate],
        queryFn: () => base44.entities.DailyRevenue.filter({ date: selectedDate }),
        staleTime: 2 * 60 * 1000,
    });

    const { data: cashbookEntries = [] } = useQuery({
        queryKey: ['cashbook-entries'],
        queryFn: () => base44.entities.CashbookEntry.list('-date', 90),
        staleTime: 2 * 60 * 1000,
    });

    const { data: timeEntries = [] } = useQuery({
        queryKey: ['time-entries'],
        queryFn: () => base44.entities.TimeEntry.list('-date', 500),
        staleTime: 2 * 60 * 1000,
    });

    // ALL entries for selected date (including non-approved) for manual review
    const allTodayEntries = useMemo(() => {
        return timeEntries.filter(te => {
            const opDate = (() => {
                if (!te.start_time) return te.date;
                const h = parseInt(te.start_time.split(':')[0]);
                if (h < 9) {
                    const d = new Date(te.date);
                    d.setDate(d.getDate() - 1);
                    return d.toISOString().split('T')[0];
                }
                return te.date;
            })();
            return opDate === selectedDate;
        });
    }, [timeEntries, selectedDate]);

    const [showTimeImport, setShowTimeImport] = useState(false);
    const [transferring, setTransferring] = useState(false);
    const [transferred, setTransferred] = useState(null); // date of last transfer

    const approveEntryMutation = useMutation({
        mutationFn: (id) => base44.entities.TimeEntry.update(id, { status: 'genehmigt' }),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['time-entries'] }),
    });

    const deleteRevenueMutation = useMutation({
        mutationFn: (id) => base44.entities.DailyRevenue.delete(id),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['daily-revenues'] }),
    });

    const handleDeleteRevenue = (day) => {
        const rev = dailyRevenues.find(r => r.date === day.date);
        if (rev?.id) deleteRevenueMutation.mutate(rev.id);
    };

    const { data: tipDistributions = [] } = useQuery({
        queryKey: ['tip-distributions'],
        queryFn: () => fetchUntilDateCovered(
            (limit) => base44.entities.TipDistribution.list('-date', limit),
            revenueHistoryFrom,
            format(new Date(), 'yyyy-MM-dd')
        ),
        staleTime: 2 * 60 * 1000,
    });

    const { data: selectedDayTipDistributions = [] } = useQuery({
        queryKey: ['tip-distributions', 'day', selectedDate],
        queryFn: () => base44.entities.TipDistribution.filter({ date: selectedDate }),
        staleTime: 2 * 60 * 1000,
    });

    const { data: employees = [] } = useQuery({
        queryKey: ['employees'],
        queryFn: () => base44.entities.Employee.filter({ is_active: true }, 'name'),
        staleTime: 5 * 60 * 1000,
    });

    const { data: salaryHistory = [] } = useQuery({
        queryKey: ['salary-history'],
        queryFn: () => base44.entities.SalaryHistory.list('-effective_date', 500),
        staleTime: 5 * 60 * 1000,
    });

    const { data: salesReports = [] } = useQuery({
        queryKey: ['sales-reports'],
        queryFn: () => base44.entities.SalesReport.list('-report_date', 100),
        staleTime: 2 * 60 * 1000,
    });

    const { data: shifts = [] } = useQuery({
        queryKey: ['shifts'],
        queryFn: () => base44.entities.Shift.list('date', 2000),
        staleTime: 5 * 60 * 1000,
    });

    const getOperatingDate = (timeEntry) => {
        const startHour = parseInt(timeEntry.start_time.split(':')[0]);
        if (startHour < 9) {
            const prevDate = new Date(timeEntry.date);
            prevDate.setDate(prevDate.getDate() - 1);
            return prevDate.toISOString().split('T')[0];
        }
        return timeEntry.date;
    };

    const todayRevenue = selectedDayRevenues[0] || dailyRevenues.find(dr => dr.date === selectedDate);

    // Smart-Engine-Empfehlung für dieses Datum (kosmetisch — gleiche historische
    // Basis wie SmartStaffingSuggestions: gleicher Wochentag ±14 Tage Vorjahr).
    const smartRecommendation = useMemo(() => {
        if (!dailyRevenues.length || !shifts.length || !selectedDate) return null;
        const target = parseISO(selectedDate + 'T12:00:00');
        const dow = getDay(target);
        const monthDay = format(target, 'MM-dd');
        const today = new Date();
        const historicalMatches = dailyRevenues.filter(r => {
            if (!r.date) return false;
            const rDate = parseISO(r.date + 'T12:00:00');
            if (getDay(rDate) !== dow) return false;
            const rMonthDay = format(rDate, 'MM-dd');
            const dayDiff = Math.abs(
                (parseInt(monthDay.slice(0, 2)) * 31 + parseInt(monthDay.slice(3, 5))) -
                (parseInt(rMonthDay.slice(0, 2)) * 31 + parseInt(rMonthDay.slice(3, 5)))
            );
            return dayDiff <= 14 && rDate < today;
        });
        const recentMatches = dailyRevenues.filter(r => {
            if (!r.date) return false;
            const rDate = parseISO(r.date + 'T12:00:00');
            if (getDay(rDate) !== dow) return false;
            const diff = (today - rDate) / 86400000;
            return diff >= 7 && diff <= 56;
        });
        const allMatches = [...historicalMatches, ...recentMatches];
        const uniqueMatches = [...new Map(allMatches.map(m => [m.id, m])).values()];
        const staffCounts = uniqueMatches.map(r => shifts.filter(s => s.date === r.date).length).filter(c => c > 0);
        if (staffCounts.length === 0) return null;
        const avg = staffCounts.reduce((a, b) => a + b, 0) / staffCounts.length;
        return Math.round(avg);
    }, [dailyRevenues, shifts, selectedDate]);

    const todayTipDistribution = selectedDayTipDistributions[0] || tipDistributions.find(td => td.date === selectedDate);
    const todaySalesReport = salesReports.find(sr => sr.report_date === selectedDate && sr.processing_status === 'completed');
    const employeeMap = useMemo(() => new Map(employees.map(emp => [emp.id, emp])), [employees]);

    // Build enriched time entries for the day
    const todayTimeEntriesWithRates = useMemo(() => {
        const dayEntries = timeEntries.filter(te => getOperatingDate(te) === selectedDate && te.status === 'genehmigt');

        if (todaySalesReport?.labor_costs_details && Array.isArray(todaySalesReport.labor_costs_details)) {
            return todaySalesReport.labor_costs_details.map((detail, idx) => {
                const emp = employees.find(e => e.id === detail.employee_id) || null;
                return {
                    id: `report-${idx}`,
                    employee_id: detail.employee_id || `unknown-${idx}`,
                    employee_name: detail.employee_name || 'Unbekannt',
                    total_hours: detail.hours || 0,
                    hourly_rate: detail.hourly_rate || 0,
                    cost: detail.cost || 0,
                    date: selectedDate,
                    start_time: '',
                    end_time: '',
                    _isDaily: emp ? isDailyPaid(emp) : (detail.hourly_rate > 0),
                    _contractType: emp?.contract_type || '',
                    _role: emp?.role || '',
                };
            });
        }

        return dayEntries.map(te => {
            const emp = employeeMap.get(te.employee_id);
            const hourlyRate = emp ? rateForEntry(emp, te, salaryHistory) : 0;
            // Pause wird bei SAVO bis 45 Min pro Schicht mitbezahlt
            const paidHours = (te.total_hours || 0) + Math.min(te.break_minutes || 0, 45) / 60;
            return {
                ...te,
                hourly_rate: hourlyRate,
                cost: paidHours * hourlyRate,
                _isDaily: emp ? isDailyPaid(emp) : false,
                _contractType: emp?.contract_type || '',
                _role: emp?.role || '',
            };
        });
    }, [timeEntries, selectedDate, todaySalesReport, employees, employeeMap, salaryHistory]);

    // Split into daily-paid vs full-time
    const dailyPaidEntries = todayTimeEntriesWithRates.filter(e => e._isDaily);
    const fullTimeEntries = todayTimeEntriesWithRates.filter(e => !e._isDaily);

    const calculatedDailyLaborCost = dailyPaidEntries.reduce((s, e) => s + e.cost, 0);
    const calculatedFullTimeLaborCost = fullTimeEntries.reduce((s, e) => s + e.cost, 0);

    // Use manual values if set, otherwise use calculated
    const dailyLaborCost = todayRevenue?.manual_labor_cost_daily ?? calculatedDailyLaborCost;
    const fullTimeLaborCost = todayRevenue?.manual_labor_cost_fulltime ?? calculatedFullTimeLaborCost;
    const totalLaborCost = dailyLaborCost + fullTimeLaborCost;

    const hasManualdaily = todayRevenue?.manual_labor_cost_daily != null;
    const hasManualFulltime = todayRevenue?.manual_labor_cost_fulltime != null;

    const saveManualCost = async (type) => {
        const val = parseFloat(manualInput.replace(',', '.'));
        if (isNaN(val) || val < 0) return;
        setSavingManual(true);
        const field = type === 'daily' ? 'manual_labor_cost_daily' : 'manual_labor_cost_fulltime';
        if (todayRevenue?.id) {
            await base44.entities.DailyRevenue.update(todayRevenue.id, { [field]: val });
        } else {
            await base44.entities.DailyRevenue.create({ date: selectedDate, revenue: 0, [field]: val });
        }
        queryClient.invalidateQueries({ queryKey: ['daily-revenues'] });
        setSavingManual(false);
        setEditingManual(null);
    };

    const clearManualCost = async (type) => {
        const field = type === 'daily' ? 'manual_labor_cost_daily' : 'manual_labor_cost_fulltime';
        if (todayRevenue?.id) {
            await base44.entities.DailyRevenue.update(todayRevenue.id, { [field]: null });
            queryClient.invalidateQueries({ queryKey: ['daily-revenues'] });
        }
    };

    // ── Kassenbuch-Transfer ──────────────────────────────────────────────────────
    // Prüfen ob für dieses Datum bereits ein Z-Abschlag-Eintrag im Kassenbuch existiert
    const alreadyTransferred = cashbookEntries.some(e =>
        e.date === selectedDate && e.source === 'z_abschlag'
    );

    const handleTransferToCashbook = async () => {
        if (!todayRevenue) return;
        closingFlow.click();
        setTransferring(true);
        try {
            const entries = [];
            const dateStr = selectedDate;
            const pdfUrl  = todayRevenue.pdf_url || null;
            const notiz   = `Z-Abschlag ${dateStr}${pdfUrl ? ' (Anhang vorhanden)' : ''}`;

            // Bar-Einnahme
            if (todayRevenue.revenue_cash > 0) {
                entries.push({
                    date:           dateStr,
                    time:           '23:59',
                    entry_type:     'Einnahme',
                    amount:         todayRevenue.revenue_cash,
                    amount_net:     todayRevenue.revenue_cash / 1.19,
                    tax_rate:       19,
                    tax_amount:     todayRevenue.revenue_cash - (todayRevenue.revenue_cash / 1.19),
                    category:       'Umsatz Bar',
                    description:    notiz,
                    payment_method: 'Bar',
                    file_url:       pdfUrl,
                    source:         'z_abschlag',
                    status:         'gebucht',
                });
            }

            // EC-Einnahme
            if (todayRevenue.revenue_ec > 0) {
                entries.push({
                    date:           dateStr,
                    time:           '23:59',
                    entry_type:     'Einnahme',
                    amount:         todayRevenue.revenue_ec,
                    amount_net:     todayRevenue.revenue_ec / 1.19,
                    tax_rate:       19,
                    tax_amount:     todayRevenue.revenue_ec - (todayRevenue.revenue_ec / 1.19),
                    category:       'Umsatz EC',
                    description:    notiz,
                    payment_method: 'EC',
                    file_url:       pdfUrl,
                    source:         'z_abschlag',
                    status:         'gebucht',
                });
            }

            // Fallback: nur Gesamtumsatz wenn Bar/EC nicht getrennt
            if (entries.length === 0 && todayRevenue.revenue > 0) {
                entries.push({
                    date:           dateStr,
                    time:           '23:59',
                    entry_type:     'Einnahme',
                    amount:         todayRevenue.revenue,
                    amount_net:     todayRevenue.revenue / 1.19,
                    tax_rate:       19,
                    tax_amount:     todayRevenue.revenue - (todayRevenue.revenue / 1.19),
                    category:       'Umsatz Gesamt',
                    description:    notiz,
                    payment_method: 'Bar',
                    file_url:       pdfUrl,
                    source:         'z_abschlag',
                    status:         'gebucht',
                });
            }

            for (const entry of entries) {
                await base44.entities.CashbookEntry.create(entry);
            }

            queryClient.invalidateQueries({ queryKey: ['cashbook-entries'] });
            setTransferred(dateStr);
            closingFlow.finish('done');
        } catch (e) {
            closingFlow.error('unknown');
            console.error(e);
        } finally {
            setTransferring(false);
        }
    };
    // ─────────────────────────────────────────────────────────────────────────────

    const revenue = todayRevenue?.revenue || 0;
    const barMinusPersonnel = revenue > 0 ? revenue - dailyLaborCost : null;
    const totalRatio = revenue > 0 ? (totalLaborCost / revenue) * 100 : null;
    const dailyRatio = revenue > 0 ? (dailyLaborCost / revenue) * 100 : null;

    const staffCount = new Set(todayTimeEntriesWithRates.map(te => te.employee_id)).size;

    // Trinkgeld ausschließlich aus dem echten Kassenbericht (DailyRevenue.revenue_tips).
    // Fehlt der Wert, wird nichts geschätzt.
    const todayTips = tipsOf(todayRevenue);
    const tipPeople = useMemo(() => {
        const map = new Map();
        todayTimeEntriesWithRates.forEach(te => {
            if (te.employee_id) map.set(te.employee_id, te.employee_name || te.employee_id);
        });
        return [...map.entries()].map(([employee_id, employee_name]) => ({ employee_id, employee_name }));
    }, [todayTimeEntriesWithRates]);
    const tipPeopleCount = tipPeople.length || staffCount;
    const tipPerPerson = todayTips && tipPeopleCount > 0 ? todayTips / tipPeopleCount : null;

    // ── Auto-Vorausfüllen von is_vacation aus BW-Schulferien ──────────────────────
    // Beim Öffnen eines Tages: wenn eine Schulferienspanne vorliegt und die
    // DailyRevenue noch keinen is_vacation-Wert hat, wird er automatisch gesetzt.
    // Editierbar: bei Abweichung kann der Wert jederzeit überschrieben werden.
    const schoolVacationForSelected = useMemo(() => getSchoolVacation(selectedDate), [selectedDate]);
    const [vacationOverride, setVacationOverride] = useState(null);

    React.useEffect(() => {
        // Reset des manuellen Overrides beim Datumswechsel
        setVacationOverride(null);
    }, [selectedDate]);

    const isVacationActual = vacationOverride ?? todayRevenue?.is_vacation;
    const shouldPreFillVacation = schoolVacationForSelected && (todayRevenue?.is_vacation == null);

    // Auto-Vorausfüllen beim Öffnen eines Tages ohne is_vacation-Wert
    React.useEffect(() => {
        let cancelled = false;
        const autoFillVacation = async () => {
            if (!schoolVacationForSelected) return;
            // Nur auffüllen, wenn die DailyRevenue existiert und is_vacation noch nicht gesetzt ist
            if (!todayRevenue?.id) return;
            if (todayRevenue?.is_vacation != null) return;
            try {
                await base44.entities.DailyRevenue.update(todayRevenue.id, { is_vacation: true });
                if (!cancelled) queryClient.invalidateQueries({ queryKey: ['daily-revenues'] });
            } catch (e) {
                console.error('[DailyAnalysis] Auto-Fill is_vacation fehlgeschlagen:', e);
            }
        };
        autoFillVacation();
        return () => { cancelled = true; };
    }, [todayRevenue?.id, schoolVacationForSelected]);

    // Toggle is_vacation (manuell überschreibbar)
    const toggleVacation = async () => {
        const next = !isVacationActual;
        setVacationOverride(next);
        try {
            if (todayRevenue?.id) {
                await base44.entities.DailyRevenue.update(todayRevenue.id, { is_vacation: next });
            } else {
                await base44.entities.DailyRevenue.create({ date: selectedDate, revenue: 0, is_vacation: next });
            }
            queryClient.invalidateQueries({ queryKey: ['daily-revenues'] });
        } catch (e) {
            console.error('[DailyAnalysis] Toggle is_vacation fehlgeschlagen:', e);
        }
    };

    const handleReanalyzeAll = async () => {
        const withPDF = dailyRevenues.filter(r => r.pdf_url);
        if (withPDF.length === 0) { alert('Keine Einträge mit PDF vorhanden.'); return; }
        setReanalyzingAll(true);
        setReanalyzeProgress({ done: 0, total: withPDF.length, errors: [] });
        setReanalyzeOpen(true);
        const errors = [];
        for (let i = 0; i < withPDF.length; i++) {
            const record = withPDF[i];
            try {
                const result = await base44.integrations.Core.InvokeLLM({
                    prompt: `Analysiere diese Z-Abschlag PDF. Extrahiere: Gesamtumsatz, Bar-Umsatz, EC-Umsatz, Gutschein-Umsatz, Externe Zahlung, Trinkgeld, MwSt, Eigenbedarf. Gib JSON zurück.`,
                    file_urls: [record.pdf_url],
                    response_json_schema: {
                        type: 'object',
                        properties: {
                            revenue: { type: 'number' }, revenue_cash: { type: 'number' },
                            revenue_ec: { type: 'number' }, vat: { type: 'number' },
                            own_consumption: { type: 'number' },
                            revenue_voucher: { type: 'number' },
                            revenue_external: { type: 'number' },
                            revenue_tips: { type: 'number' },
                        },
                        required: ['revenue']
                    }
                });
                if (result.revenue) {
                    await base44.entities.DailyRevenue.update(record.id, {
                        revenue: result.revenue,
                        revenue_cash: result.revenue_cash ?? record.revenue_cash,
                        revenue_ec: result.revenue_ec ?? record.revenue_ec,
                        vat: result.vat ?? record.vat,
                        own_consumption: result.own_consumption ?? record.own_consumption,
                        revenue_voucher: result.revenue_voucher ?? record.revenue_voucher,
                        revenue_external: result.revenue_external ?? record.revenue_external,
                        revenue_tips: result.revenue_tips ?? record.revenue_tips,
                    });
                } else {
                    errors.push(`${record.date}: Kein Umsatz erkannt`);
                }
            } catch (e) {
                errors.push(`${record.date}: ${e.message}`);
            }
            setReanalyzeProgress({ done: i + 1, total: withPDF.length, errors: [...errors] });
        }
        setReanalyzingAll(false);
        queryClient.invalidateQueries({ queryKey: ['daily-revenues'] });
    };

    if (!permissions.canViewAnalytics && !permissions.isManager) return <PermissionDenied />;

    return (
        <div className="max-w-3xl mx-auto px-5 py-4 sm:py-6 space-y-3 pb-24 md:pb-8">

            {/* Header */}
            <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h1 className="page-title">Tagesabrechnung</h1>
                        <p className="text-sm text-muted-foreground">Z-Abschlag · Personal · Trinkgeld</p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="outline" size="icon" className="w-9 h-9 min-h-[36px]">
                                    <MoreHorizontal className="w-4 h-4" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
                                <DropdownMenuItem
                                    onClick={handleReanalyzeAll}
                                    disabled={reanalyzingAll || dailyRevenues.filter(r => r.pdf_url).length === 0}
                                >
                                    {reanalyzingAll
                                        ? <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                        : <RefreshCw className="w-4 h-4 mr-2" />
                                    }
                                    PDFs neu analysieren ({dailyRevenues.filter(r => r.pdf_url).length})
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>

                {/* View mode tabs */}
                <div className="flex gap-1 p-1 bg-card border border-border rounded-xl">
                    {[{k:'tag',l:'Tag'},{k:'week',l:'Woche'},{k:'month',l:'Monat'},{k:'quarter',l:'Quartal'},{k:'year',l:'Jahr'}].map(({k,l}) => (
                        <button key={k} onClick={() => setViewMode(k)}
                            className={cn('flex-1 py-2 text-xs font-semibold rounded-lg transition-all',
                                viewMode === k ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                            )}>{l}</button>
                    ))}
                </div>

                {/* Progress */}
                {reanalyzeOpen && (
                    <div className="bg-card border border-border rounded-xl p-3 space-y-2">
                        <div className="flex items-center justify-between">
                            <p className="text-sm font-semibold text-foreground">
                                {reanalyzingAll ? `Analysiere... ${reanalyzeProgress.done}/${reanalyzeProgress.total}` : `Fertig ${reanalyzeProgress.done}/${reanalyzeProgress.total}`}
                            </p>
                            {!reanalyzingAll && (
                                <button onClick={() => setReanalyzeOpen(false)} className="text-muted-foreground text-xs">✕</button>
                            )}
                        </div>
                        <div className="w-full bg-secondary rounded-full h-1.5">
                            <div className="bg-status-warn/70 h-1.5 rounded-full transition-all"
                                style={{ width: `${reanalyzeProgress.total ? (reanalyzeProgress.done / reanalyzeProgress.total) * 100 : 0}%` }} />
                        </div>
                        {!reanalyzingAll && reanalyzeProgress.errors.length === 0 && (
                            <p className="text-xs text-status-ok flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Alle PDFs erfolgreich analysiert.
                            </p>
                        )}
                        {reanalyzeProgress.errors.map((e, i) => <p key={i} className="text-xs text-status-danger">⚠️ {e}</p>)}
                    </div>
                )}

                {/* Date picker */}
                <div className="flex items-center gap-2">
                    <button
                        onClick={() => setSelectedDate(format(subDays(parseISO(selectedDate), 1), 'yyyy-MM-dd'))}
                        className="w-10 h-10 flex items-center justify-center rounded-xl bg-card border border-border text-muted-foreground hover:text-foreground transition-colors"
                    >
                        <ChevronLeft className="w-5 h-5" />
                    </button>

                    <label className="relative flex-1 flex items-center gap-2 px-3 py-2.5 rounded-xl bg-card border border-border text-foreground cursor-pointer">
                        <CalendarDays className="w-4 h-4 text-status-warn shrink-0" />
                        <span className="font-medium text-sm flex-1 text-center">
                            {isToday(parseISO(selectedDate))
                                ? 'Heute'
                                : format(parseISO(selectedDate), 'EEE, dd. MMM yyyy', { locale: de })}
                        </span>
                        <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)}
                            className="absolute inset-0 opacity-0 cursor-pointer w-full" />
                    </label>

                    <button
                        onClick={() => setSelectedDate(format(addDays(parseISO(selectedDate), 1), 'yyyy-MM-dd'))}
                        disabled={isToday(parseISO(selectedDate))}
                        className="w-10 h-10 flex items-center justify-center rounded-xl bg-card border border-border text-muted-foreground hover:text-foreground transition-colors disabled:opacity-30"
                    >
                        <ChevronRight className="w-5 h-5" />
                    </button>

                    {!isToday(parseISO(selectedDate)) && (
                        <button onClick={() => setSelectedDate(format(new Date(), 'yyyy-MM-dd'))}
                            className="px-3 py-2 rounded-xl bg-status-warn/20 border border-status-warn/40 text-status-warn text-sm whitespace-nowrap">
                            Heute
                        </button>
                    )}
                </div>
            </div>

            {/* Period analysis — shown instead of day view when not 'tag' */}
            {viewMode !== 'tag' && (
                <PeriodAnalysis
                    period={viewMode}
                    selectedDate={selectedDate}
                    dailyRevenues={dailyRevenues}
                    timeEntries={timeEntries}
                    tipDistributions={tipDistributions}
                    employees={employees}
                    salaryHistory={salaryHistory}
                />
            )}

            {viewMode === 'tag' && <InsightsPanel
                revenue={revenue}
                dailyLaborCost={dailyLaborCost}
                fullTimeLaborCost={fullTimeLaborCost}
                dailyPaidCount={dailyPaidEntries.length}
                fullTimeCount={fullTimeEntries.length}
                totalRatio={totalRatio}
                barMinusPersonnel={barMinusPersonnel}
                staffCount={staffCount}
                dailyTimeEntriesCount={todayTimeEntriesWithRates.length}
                hasRevenue={!!todayRevenue}
            />}

            {/* Kosmetische Feedback-Zeile — Smart-Empfehlung vs. getippte Betriebsamkeit */}
            {viewMode === 'tag' && todayRevenue && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-primary/5 border border-primary/20 text-xs text-muted-foreground">
                    <Activity className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span>
                        Empfehlung war <strong className="text-foreground">{smartRecommendation != null ? `${smartRecommendation} Personen` : '—'}</strong>
                        {' · '}
                        getippt <strong className="text-foreground">{todayRevenue.busyness_level ?? '—'}</strong>
                        {' · '}
                        Betriebsamkeit <strong className="text-foreground">{todayRevenue.busyness_level ? BUSYNESS_LABELS[todayRevenue.busyness_level] : '—'}</strong>
                    </span>
                </div>
            )}

            {viewMode === 'tag' && (
            <div className="space-y-4">

            {/* Bestellbericht-Import (xlsx → PosTagesumsatz, inkl. Kassenkontrolle) */}
            <BestellberichtImport />

            {/* Vorbelegung aus flatpay-Bestellbericht (nur wenn Datensatz existiert) */}
            <PosUmsatzVorbelegungCard selectedDate={selectedDate} todayRevenue={todayRevenue} />

            {/* Barauszahlungen von Gutscheinen am gewählten Tag (verlassen die Kasse) */}
            <VoucherPayoutHint date={selectedDate} />

            {/* Empty State — kein Z-Abschlag */}
            {!todayRevenue && (
                <Card className="border-dashed border-border bg-card">
                    <CardContent className="py-10 flex flex-col items-center gap-3 text-center">
                        <div className="w-12 h-12 rounded-2xl bg-status-warn/10 flex items-center justify-center">
                            <Upload className="w-6 h-6 text-status-warn" />
                        </div>
                        <div>
                            <p className="font-semibold text-foreground">Kein Z-Abschlag für diesen Tag</p>
                            <p className="text-xs text-muted-foreground mt-0.5">PDF hochladen um Umsatz, Personal und Trinkgeld zu analysieren</p>
                        </div>
                        <Button
                            onClick={() => setUploadModalOpen(true)}
                            className="bg-status-warn/70 hover:bg-status-warn/70 text-white gap-2"
                        >
                            <Upload className="w-4 h-4" /> Z-Abschlag hochladen
                        </Button>
                    </CardContent>
                </Card>
            )}

            {/* KPI Grid */}
            <div className="grid grid-cols-2 gap-3">
                {/* Revenue */}
                <KpiCard icon={DollarSign} label="Tagesumsatz" value={`${revenue.toFixed(2)} €`} color="text-status-ok"
                    sub={todayRevenue ? undefined : 'Z-Abschlag nicht erfasst'}>
                    {todayRevenue && (
                        <div className="mt-2 grid grid-cols-3 gap-1 text-center">
                            <div>
                                <p className="text-[10px] text-muted-foreground">Bar</p>
                                <p className="text-[11.5px] font-semibold text-foreground">{(todayRevenue.revenue_cash || 0).toFixed(2)} €</p>
                            </div>
                            <div>
                                <p className="text-[10px] text-muted-foreground">Karte</p>
                                <p className="text-[11.5px] font-semibold text-foreground">{(todayRevenue.revenue_ec || 0).toFixed(2)} €</p>
                            </div>
                            <div>
                                <p className="text-[10px] text-muted-foreground">Eigenbedarf</p>
                                <p className="text-[11.5px] font-semibold text-foreground">{(todayRevenue.own_consumption || 0).toFixed(2)} €</p>
                            </div>
                        </div>
                    )}
                    <Button size="sm" variant="outline" className="mt-2 w-full h-8 text-xs" onClick={() => setUploadModalOpen(true)}>
                        <Upload className="w-3 h-3 mr-1" /> Z-Abschlag
                    </Button>
                </KpiCard>

                {/* Tip */}
                <KpiCard icon={Gift} label="Trinkgeld" value={todayTips ? `${todayTips.toFixed(2)} €` : '–'} color="text-primary"
                    sub={todayTips
                        ? (tipPerPerson ? `${tipPerPerson.toFixed(2)} € / Person` : 'Keine Personen erfasst')
                        : 'Trinkgeld nicht erfasst'}>
                    <Button size="sm" variant="outline" className="mt-2 w-full h-8 text-xs"
                        onClick={() => setTipCalculatorOpen(true)}
                        disabled={!todayRevenue}>
                        <Gift className="w-3 h-3 mr-1" /> Verteilen
                    </Button>
                </KpiCard>

                {/* Daily paid labor */}
                <KpiCard icon={Users} label="Aushilfen Personal"
                    value={`${dailyLaborCost.toFixed(2)} €`}
                    color="text-status-warn"
                    sub={hasManualdaily ? '✎ Manuell eingetragen' : (dailyPaidEntries.length > 0
                        ? `${new Set(dailyPaidEntries.map(e => e.employee_id)).size} Pers. · ${dailyPaidEntries.reduce((s, e) => s + (e.total_hours || 0) + Math.min(e.break_minutes || 0, 45) / 60, 0).toFixed(1)}h${dailyRatio !== null ? ` · ${dailyRatio.toFixed(1)}%` : ''}`
                        : 'Keine Zeiteinträge')}>
                    {editingManual === 'daily' ? (
                        <div className="mt-2 flex gap-1">
                            <Input type="number" min={0} step={0.01} autoFocus
                                className="h-8 text-sm flex-1" placeholder="0.00"
                                value={manualInput} onChange={e => setManualInput(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') saveManualCost('daily'); if (e.key === 'Escape') setEditingManual(null); }} />
                            <Button size="icon" className="h-8 w-8 bg-status-ok/70 hover:bg-status-ok/70" onClick={() => saveManualCost('daily')} disabled={savingManual}>
                                <Check className="w-3 h-3" />
                            </Button>
                            <Button size="icon" variant="outline" className="h-8 w-8" onClick={() => setEditingManual(null)}>
                                <X className="w-3 h-3" />
                            </Button>
                        </div>
                    ) : (
                        <div className="mt-2 flex gap-1">
                            <Button size="sm" variant="outline" className="flex-1 h-8 text-xs"
                                onClick={() => { setEditingManual('daily'); setManualInput(dailyLaborCost > 0 ? dailyLaborCost.toFixed(2) : ''); }}>
                                <Pencil className="w-3 h-3 mr-1" />Manuell
                            </Button>
                            {hasManualdaily && (
                                <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" onClick={() => clearManualCost('daily')} title="Manuellen Wert löschen">
                                    <X className="w-3 h-3" />
                                </Button>
                            )}
                        </div>
                    )}
                </KpiCard>

                {/* Full-time labor */}
                <KpiCard icon={Users} label="Festangestellte"
                    value={`${fullTimeLaborCost.toFixed(2)} €`}
                    color="text-primary"
                    sub={hasManualFulltime ? '✎ Manuell eingetragen' : (fullTimeEntries.length > 0
                        ? `${new Set(fullTimeEntries.map(e => e.employee_id)).size} Pers. · nur Info`
                        : 'Keine Zeiteinträge')}>
                    {editingManual === 'fulltime' ? (
                        <div className="mt-2 flex gap-1">
                            <Input type="number" min={0} step={0.01} autoFocus
                                className="h-8 text-sm flex-1" placeholder="0.00"
                                value={manualInput} onChange={e => setManualInput(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') saveManualCost('fulltime'); if (e.key === 'Escape') setEditingManual(null); }} />
                            <Button size="icon" className="h-8 w-8 bg-status-ok/70 hover:bg-status-ok/70" onClick={() => saveManualCost('fulltime')} disabled={savingManual}>
                                <Check className="w-3 h-3" />
                            </Button>
                            <Button size="icon" variant="outline" className="h-8 w-8" onClick={() => setEditingManual(null)}>
                                <X className="w-3 h-3" />
                            </Button>
                        </div>
                    ) : (
                        <div className="mt-2 flex gap-1">
                            <Button size="sm" variant="outline" className="flex-1 h-8 text-xs"
                                onClick={() => { setEditingManual('fulltime'); setManualInput(fullTimeLaborCost > 0 ? fullTimeLaborCost.toFixed(2) : ''); }}>
                                <Pencil className="w-3 h-3 mr-1" />Manuell
                            </Button>
                            {hasManualFulltime && (
                                <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" onClick={() => clearManualCost('fulltime')} title="Manuellen Wert löschen">
                                    <X className="w-3 h-3" />
                                </Button>
                            )}
                        </div>
                    )}
                </KpiCard>
            </div>

            {/* Betriebsamkeit — 5 Stufen */}
            <Card className="border-border bg-card">
                <CardContent className="px-4 py-3">
                    <div className="flex items-center justify-between mb-2.5">
                        <div className="flex items-center gap-2">
                            <Activity className="w-4 h-4 text-primary" />
                            <p className="text-sm font-semibold text-foreground">Betriebsamkeit</p>
                        </div>
                        <div className="flex items-center gap-3">
                            {/* Schulferien-Indikator — automatisch aus BW-Ferien vorbefüllt, editierbar */}
                            {schoolVacationForSelected && (
                                <button
                                    onClick={toggleVacation}
                                    className="flex items-center gap-1.5 text-[11px] text-primary hover:text-primary transition-colors"
                                    title="Schulferien BW — automatisch vorbefüllt. Klick zum Überschreiben."
                                >
                                    <span className={cn(
                                        'w-3.5 h-3.5 rounded border flex items-center justify-center transition-all',
                                        isVacationActual ? 'bg-primary border-primary text-white' : 'border-primary/40 text-transparent'
                                    )}>
                                        {isVacationActual && <Check className="w-2.5 h-2.5" />}
                                    </span>
                                    🏫 {schoolVacationForSelected.name}
                                </button>
                            )}
                            <button
                                onClick={() => setBackfillOpen(true)}
                                className="text-[10px] text-muted-foreground hover:text-primary flex items-center gap-1"
                            >
                                <History className="w-3 h-3" />
                                Historie nachtragen
                            </button>
                        </div>
                    </div>
                    <div className="flex gap-1.5">
                        {[
                            { level: 1, label: 'Ruhig', color: 'bg-primary/15 text-primary border-primary/30', desc: 'Kaum Gäste' },
                            { level: 2, label: 'Entspannt', color: 'bg-primary/15 text-primary border-primary/30', desc: 'Locker' },
                            { level: 3, label: 'Normal', color: 'bg-status-warn/15 text-status-warn border-status-warn/30', desc: 'Üblich' },
                            { level: 4, label: 'Lebhaft', color: 'bg-status-warn/15 text-status-warn border-status-warn/30', desc: 'Viel los' },
                            { level: 5, label: 'Stark', color: 'bg-status-danger/15 text-status-danger border-status-danger/30', desc: 'Grenzbereich' },
                        ].map(({ level, label, color, desc }) => {
                            const selected = todayRevenue?.busyness_level === level;
                            return (
                                <button
                                    key={level}
                                    onClick={async () => {
                                        try {
                                            if (todayRevenue?.id) {
                                                await base44.entities.DailyRevenue.update(todayRevenue.id, { busyness_level: level });
                                            } else {
                                                await base44.entities.DailyRevenue.create({ date: selectedDate, revenue: 0, busyness_level: level });
                                            }
                                            queryClient.invalidateQueries({ queryKey: ['daily-revenues'] });
                                        } catch (e) { console.error(e); }
                                    }}
                                    className={cn(
                                        'flex-1 py-2.5 rounded-xl border text-center transition-all',
                                        selected
                                            ? cn(color, 'border-2 scale-105 shadow-sm')
                                            : 'border-border text-muted-foreground hover:text-foreground'
                                    )}
                                >
                                    <span className="text-lg font-bold block leading-none">{level}</span>
                                    <span className="text-[10px] font-medium block mt-0.5">{label}</span>
                                </button>
                            );
                        })}
                    </div>
                </CardContent>
            </Card>

            {/* Kassenbuch Transfer — prominent nach KPI-Cards */}
            {todayRevenue && (
                <Card className={cn(
                    'border transition-all',
                    alreadyTransferred
                        ? 'border-status-ok/30 bg-status-ok/5'
                        : 'border-primary/30 bg-primary/5'
                )}>
                    <CardContent className="px-4 py-3">
                        <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center shrink-0',
                                    alreadyTransferred ? 'bg-status-ok/15' : 'bg-primary/15'
                                )}>
                                    {alreadyTransferred
                                        ? <CheckCircle2 className="w-4 h-4 text-status-ok" />
                                        : <BookOpen className="w-4 h-4 text-primary" />
                                    }
                                </div>
                                <div className="min-w-0">
                                    <p className="text-sm font-semibold text-foreground">Kassenbuch</p>
                                    <p className="text-xs text-muted-foreground">
                                        {alreadyTransferred
                                            ? 'Umsatz bereits übertragen'
                                            : `${todayRevenue.revenue?.toFixed(2) ?? '–'} € bereit zum Übertragen`
                                        }
                                    </p>
                                </div>
                            </div>
                            {alreadyTransferred ? (
                                <Badge className="bg-status-ok/15 text-status-ok border-status-ok/30 shrink-0">
                                    ✓ Übertragen
                                </Badge>
                            ) : (
                                <Button
                                    size="sm"
                                    onClick={handleTransferToCashbook}
                                    disabled={transferring}
                                    className="bg-primary/70 hover:bg-primary/70 text-white gap-1.5 shrink-0 min-h-[36px]"
                                >
                                    {transferring
                                        ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        : <ArrowDownToLine className="w-3.5 h-3.5" />
                                    }
                                    {transferring ? 'Übertrage…' : 'Ins Kassenbuch'}
                                </Button>
                            )}
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Bar minus Personnel */}
            {revenue > 0 && (
                <Card className={cn(
                    'border-2',
                    barMinusPersonnel !== null && barMinusPersonnel >= 0
                        ? 'border-status-ok/40 bg-status-ok/5'
                        : 'border-status-danger/40 bg-status-danger/5'
                )}>
                    <CardContent className="px-4 py-4">
                        <div className="flex items-center justify-between gap-3">
                            <div>
                                <p className="text-[11.5px] font-medium text-muted-foreground flex items-center gap-1.5">
                                    <TrendingDown className="w-3.5 h-3.5" />
                                    Bar minus Aushilfen-Personal
                                </p>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                    Umsatz − tägliche Personalkosten (ohne Festangestellte)
                                </p>
                            </div>
                            <div className={cn('text-2xl font-bold shrink-0',
                                barMinusPersonnel !== null && barMinusPersonnel >= 0 ? 'text-status-ok' : 'text-status-danger'
                            )}>
                                {barMinusPersonnel !== null ? `${barMinusPersonnel.toFixed(2)} €` : '–'}
                            </div>
                        </div>
                        {totalRatio !== null && (
                            <div className="mt-3 pt-3 border-t border-border/50 grid grid-cols-2 gap-2 text-sm">
                                <div>
                                    <span className="text-muted-foreground text-xs">Gesamtpersonalquote</span>
                                    <p className={cn('font-bold', totalRatio > 35 ? 'text-status-danger' : totalRatio > 25 ? 'text-status-warn' : 'text-status-ok')}>
                                        {totalRatio.toFixed(1)} %
                                    </p>
                                </div>
                                {dailyRatio !== null && dailyRatio !== totalRatio && (
                                    <div>
                                        <span className="text-muted-foreground text-xs">Quote Aushilfen</span>
                                        <p className={cn('font-bold', dailyRatio > 25 ? 'text-status-warn' : 'text-status-ok')}>
                                            {dailyRatio.toFixed(1)} %
                                        </p>
                                    </div>
                                )}
                            </div>
                        )}
                        {fullTimeEntries.length > 0 && (
                            <p className="mt-2 text-xs text-muted-foreground flex items-start gap-1">
                                <Info className="w-3 h-3 mt-0.5 shrink-0" />
                                Festangestellte ({fullTimeLaborCost.toFixed(2)} €) werden nicht abgezogen, da ihre Kosten im Monatsgehalt fixiert sind.
                            </p>
                        )}
                    </CardContent>
                </Card>
            )}

            {/* Revenue breakdown */}
            {todayRevenue && (
                <Card className="bg-card border-border">
                    <CardHeader className="pb-2 pt-4 px-4">
                        <CardTitle className="text-[12px] font-medium text-muted-foreground">Umsatz Aufschlüsselung</CardTitle>
                    </CardHeader>
                    <CardContent className="px-4 pb-4 grid grid-cols-2 gap-2">
                        {todayRevenue.revenue_cash > 0 && (
                            <div className="bg-secondary/50 rounded-lg p-2.5">
                                <p className="text-xs text-muted-foreground">Bar</p>
                                <p className="font-bold text-foreground">{todayRevenue.revenue_cash.toFixed(2)} €</p>
                            </div>
                        )}
                        {todayRevenue.revenue_ec > 0 && (
                            <div className="bg-secondary/50 rounded-lg p-2.5">
                                <p className="text-xs text-muted-foreground">EC / Karte</p>
                                <p className="font-bold text-foreground">{todayRevenue.revenue_ec.toFixed(2)} €</p>
                            </div>
                        )}
                        {todayRevenue.vat > 0 && (
                            <div className="bg-secondary/50 rounded-lg p-2.5">
                                <p className="text-xs text-muted-foreground">MwSt.</p>
                                <p className="font-bold text-foreground">{todayRevenue.vat.toFixed(2)} €</p>
                            </div>
                        )}
                        {todayRevenue.revenue_voucher > 0 && (
                            <div className="bg-secondary/50 rounded-lg p-2.5">
                                <p className="text-xs text-muted-foreground">Gutschein</p>
                                <p className="font-bold text-foreground">{todayRevenue.revenue_voucher.toFixed(2)} €</p>
                            </div>
                        )}
                        {todayRevenue.revenue_external > 0 && (
                            <div className="bg-secondary/50 rounded-lg p-2.5">
                                <p className="text-xs text-muted-foreground">Externe Zahlung</p>
                                <p className="font-bold text-foreground">{todayRevenue.revenue_external.toFixed(2)} €</p>
                            </div>
                        )}
                        {todayRevenue.revenue_tips > 0 && (
                            <div className="bg-secondary/50 rounded-lg p-2.5">
                                <p className="text-xs text-muted-foreground">Trinkgeld</p>
                                <p className="font-bold text-foreground">{todayRevenue.revenue_tips.toFixed(2)} €</p>
                            </div>
                        )}
                        {todayRevenue.own_consumption > 0 && (
                            <div className="bg-secondary/50 rounded-lg p-2.5">
                                <p className="text-xs text-muted-foreground">Eigenbedarf</p>
                                <p className="font-bold text-foreground">{todayRevenue.own_consumption.toFixed(2)} €</p>
                            </div>
                        )}
                        {(() => {
                            const summe =
                                (todayRevenue.revenue_cash || 0) +
                                (todayRevenue.revenue_ec || 0) +
                                (todayRevenue.revenue_voucher || 0) +
                                (todayRevenue.revenue_external || 0);
                            const diff = +(summe - (todayRevenue.revenue || 0)).toFixed(2);
                            if (!summe) return null;
                            return (
                                <div className="col-span-2 rounded-lg bg-surface px-3 py-2">
                                    <p className="text-[11.5px] text-muted-foreground">
                                        Zahlarten zusammen {summe.toFixed(2)} €
                                        {Math.abs(diff) < 0.01
                                            ? ' · stimmt mit dem Tagesumsatz überein'
                                            : ` · Differenz zum Tagesumsatz ${diff > 0 ? '+' : ''}${diff.toFixed(2)} €`}
                                    </p>
                                </div>
                            );
                        })()}
                    </CardContent>
                </Card>
            )}

            {/* Arbeitsgetränke / Eigenbedarf — separate Rechnung, nicht Teil des Tagesumsatzes */}
            <StaffDrinkInvoiceCard selectedDate={selectedDate} />

            {/* Manual time entry import */}
            <Card className="bg-card border-border">
                <button
                    className="w-full px-4 pt-4 pb-4 flex items-center justify-between"
                    onClick={() => setShowTimeImport(s => !s)}
                >
                    <div className="flex items-center gap-2">
                        <RefreshCw className="w-4 h-4 text-status-warn" />
                        <span className="text-sm font-semibold text-foreground">Zeiteinträge manuell abrufen</span>
                        {allTodayEntries.filter(e => e.status !== 'genehmigt').length > 0 && (
                            <span className="bg-status-warn/70 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                                {allTodayEntries.filter(e => e.status !== 'genehmigt').length}
                            </span>
                        )}
                    </div>
                    {showTimeImport ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
                </button>
                {showTimeImport && (
                    <CardContent className="px-4 pb-4 pt-0 space-y-2">
                        {allTodayEntries.length === 0 ? (
                            <p className="text-sm text-muted-foreground py-2 text-center">Keine Zeiteinträge für diesen Tag gefunden.</p>
                        ) : (
                            allTodayEntries.map(te => {
                                const emp = employeeMap.get(te.employee_id);
                                const isApproved = te.status === 'genehmigt';
                                return (
                                    <div key={te.id} className="flex items-center gap-3 py-2 border-b border-border/40 last:border-0">
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-medium text-foreground">{te.employee_name}</p>
                                            <p className="text-xs text-muted-foreground">
                                                {te.start_time && te.end_time ? `${te.start_time} – ${te.end_time} · ` : ''}
                                                {((te.total_hours || 0) + Math.min(te.break_minutes || 0, 45) / 60).toFixed(2)}h{te.break_minutes ? ` (inkl. ${te.break_minutes}m Pause)` : ''}
                                                {emp ? ` · ${(((te.total_hours || 0) + Math.min(te.break_minutes || 0, 45) / 60) * rateForEntry(emp, te, salaryHistory)).toFixed(2)} €` : ''}
                                            </p>
                                        </div>
                                        {isApproved ? (
                                            <span className="flex items-center gap-1 text-xs text-status-ok font-semibold shrink-0">
                                                <CheckCircle2 className="w-3.5 h-3.5" />Genehmigt
                                            </span>
                                        ) : (
                                            <Button size="sm"
                                                onClick={() => approveEntryMutation.mutate(te.id)}
                                                disabled={approveEntryMutation.isPending}
                                                className="h-8 bg-status-ok/70 hover:bg-status-ok/70 text-white text-xs gap-1 shrink-0">
                                                <Check className="w-3 h-3" />
                                                Übernehmen
                                            </Button>
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </CardContent>
                )}
            </Card>

            {/* Personnel details */}
            {todayTimeEntriesWithRates.length > 0 && (
                <Card className="bg-card border-border">
                    <CardHeader className="pb-2 pt-4 px-4">
                        <CardTitle className="text-[12px] font-medium text-muted-foreground">Personalkosten Details</CardTitle>
                    </CardHeader>
                    <CardContent className="px-4 pb-4 space-y-2">
                        {dailyPaidEntries.length > 0 && (
                            <div>
                                <p className="text-xs font-semibold text-status-warn mb-1.5">Aushilfen (fließen in Kalkulation ein)</p>
                                {dailyPaidEntries.map(te => (
                                    <div key={te.id} className="flex items-center justify-between py-2 border-b border-border/40 last:border-0">
                                        <div>
                                            <p className="text-sm font-medium text-foreground">{te.employee_name}</p>
                                            <p className="text-xs text-muted-foreground">{((te.total_hours || 0) + Math.min(te.break_minutes || 0, 45) / 60).toFixed(1)}h × {te.hourly_rate.toFixed(2)} € (Pause bis 45 Min mitbezahlt)</p>
                                        </div>
                                        <span className="font-bold text-status-warn">{te.cost.toFixed(2)} €</span>
                                    </div>
                                ))}
                            </div>
                        )}
                        {fullTimeEntries.length > 0 && (
                            <div className={dailyPaidEntries.length > 0 ? 'pt-2' : ''}>
                                <p className="text-xs font-semibold text-primary mb-1.5">Festangestellte (nur Info, nicht in Tageskalkulation)</p>
                                {fullTimeEntries.map(te => (
                                    <div key={te.id} className="flex items-center justify-between py-2 border-b border-border/40 last:border-0 opacity-70">
                                        <div>
                                            <p className="text-sm font-medium text-foreground">{te.employee_name}</p>
                                            <p className="text-xs text-muted-foreground">{((te.total_hours || 0) + Math.min(te.break_minutes || 0, 45) / 60).toFixed(1)}h · {te._role || te._contractType}</p>
                                        </div>
                                        <span className="font-bold text-primary">{te.cost.toFixed(2)} €</span>
                                    </div>
                                ))}
                            </div>
                        )}
                        {todaySalesReport && (
                            <p className="text-xs text-muted-foreground pt-1">✓ Daten aus Verkaufsbericht</p>
                        )}
                    </CardContent>
                </Card>
            )}

            {/* Tip distribution */}
            {todayTips != null && (
                <Card className="bg-card border-border">
                    <CardHeader className="pb-2 pt-4 px-4">
                        <CardTitle className="text-[12px] font-medium text-muted-foreground flex items-center gap-1.5">
                            <Gift className="w-3.5 h-3.5" /> Trinkgeldverteilung
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="px-4 pb-4 space-y-2">
                        <Alert className="bg-primary/20 border-primary py-2">
                            <AlertDescription className="text-primary text-xs">
                                {todayTips.toFixed(2)} € Trinkgeld aus dem Kassenbericht für {tipPeopleCount} {tipPeopleCount === 1 ? 'Person' : 'Personen'}
                                {tipPerPerson ? ` · ${tipPerPerson.toFixed(2)} € / Person` : ''}
                            </AlertDescription>
                        </Alert>
                        {splitEvenly(todayTips, tipPeople).map(detail => (
                            <div key={detail.employee_id} className="flex items-center justify-between py-2 border-b border-border/40 last:border-0">
                                <span className="text-sm font-medium text-foreground">{detail.employee_name}</span>
                                <span className="font-bold text-primary">{detail.tip_amount.toFixed(2)} €</span>
                            </div>
                        ))}
                        {tipPeople.length === 0 && (
                            <p className="text-xs text-muted-foreground">Keine gestempelten Personen für diesen Tag erfasst.</p>
                        )}
                    </CardContent>
                </Card>
            )}

            </div>
            )}

            {/* History — always visible */}
            <DailyRevenueList
                revenues={dailyRevenues}
                timeEntries={timeEntries}
                tipDistributions={tipDistributions}
                employees={employees}
                salaryHistory={salaryHistory}
                onSelectDate={(d) => { setSelectedDate(d); setViewMode('tag'); }}
                selectedDate={selectedDate}
                onDelete={handleDeleteRevenue}
            />

            {/* Modals */}
            <PDFUploadModal
                open={uploadModalOpen}
                onOpenChange={setUploadModalOpen}
                selectedDate={selectedDate}
                onSuccess={() => queryClient.invalidateQueries({ queryKey: ['daily-revenues'] })}
            />
            <TipCalculator
                open={tipCalculatorOpen}
                onOpenChange={setTipCalculatorOpen}
                date={selectedDate}
                revenue={revenue}
                revenueTips={todayTips}
                staffCount={staffCount}
                people={tipPeople}
                existing={todayTipDistribution}
                onSuccess={() => queryClient.invalidateQueries({ queryKey: ['tip-distributions'] })}
            />

            {backfillOpen && <BusynessBackfill onClose={() => setBackfillOpen(false)} />}
        </div>
    );
}