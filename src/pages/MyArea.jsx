import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { User, Umbrella, RepeatIcon, QrCode, Bell, Scale, Settings, FileText, ChevronRight, Shield } from 'lucide-react';
import { usePermissions } from '@/components/auth/usePermissions';

// Import existing page components
import MyProfilePage from '@/components/profile/MyProfile';
import VacationPage from '@/components/profile/Vacation';
import ShiftSwapSection from '@/components/shifts/ShiftSwapSection';
import DigitalBusinessCard from '@/components/company/DigitalBusinessCard';
import NotificationSettingsPage from '@/components/profile/NotificationSettings';
import LegalTabContent from '@/components/legal/LegalTabContent';
import PrivacyCenter from '@/components/privacy/PrivacyCenter';
import SettingsTabContent from '@/components/settings/SettingsTabContent';
import { getOneSignalStatus } from '@/lib/useOneSignal';
import { useQuery } from '@tanstack/react-query';
import { COMPANY_INFO_QUERY_KEY, loadCompanyInfoRecords } from '@/lib/companyInfo';

// ── Push-Status Diagnosezeile (Settings-Tab) ────────────────────────────────
function PushStatusLine() {
    const [status, setStatus] = useState(() => getOneSignalStatus());

    useEffect(() => {
        const update = () => setStatus(getOneSignalStatus());
        update();
        const interval = setInterval(update, 3000);
        return () => clearInterval(interval);
    }, []);

    const dot = status.status === 'active' ? 'bg-status-ok/70' : status.status === 'error' ? 'bg-status-danger/70' : 'bg-muted-foreground/40';
    const label = status.status === 'active' ? 'aktiv' : status.status === 'error' ? 'Fehler' : 'warte…';

    return (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-card border border-border text-xs text-muted-foreground">
            <span className={`w-2 h-2 rounded-full shrink-0 ${dot}`} />
            <span className="font-medium text-foreground">Push-Status:</span>
            <span>{label}</span>
            <span className="text-muted-foreground/60">·</span>
            <span>Sub: {status.subscriptionId ? 'ja' : 'nein'}</span>
            <span className="text-muted-foreground/60">·</span>
            <span>Perm: {status.permission}</span>
            {status.externalId && (
                <>
                    <span className="text-muted-foreground/60">·</span>
                    <span className="truncate max-w-[120px]">ID: {String(status.externalId).slice(0, 8)}…</span>
                </>
            )}
            {status.error && (
                <>
                    <span className="text-muted-foreground/60">·</span>
                    <span className="text-status-danger truncate max-w-[160px]" title={status.error}>{status.error}</span>
                </>
            )}
        </div>
    );
}

export default function MyAreaPage() {
    const permissions = usePermissions();
    const [activeTab, setActiveTab] = useState('profile');
    const [searchParams, setSearchParams] = useSearchParams();
    const reverseTabMap = { profile: 'profil', vacation: 'urlaub', swaps: 'tauschen', card: 'visitenkarte', notifications: 'benachrichtigungen', data: 'daten', legal: 'rechtliches', settings: 'einstellungen' };

    // URL-Tab-Parameter auslesen (?tab=profil|urlaub|tauschen|visitenkarte|verfuegbarkeiten|benachrichtigungen|rechtliches)
    useEffect(() => {
        const tab = searchParams.get('tab');
        if (tab) {
            const tabMap = {
                profil: 'profile',
                urlaub: 'vacation',
                tauschen: 'swaps',
                visitenkarte: 'card',
                benachrichtigungen: 'notifications',
                daten: 'data',
                rechtliches: 'legal',
                einstellungen: 'settings',
            };
            if (tabMap[tab]) setActiveTab(tabMap[tab]);
        }
    }, [searchParams]);

    // Im gemeinsamen Cache liegt immer eine Liste — hier auf den ersten Satz reduziert.
    const { data: companyRecords } = useQuery({
        queryKey: COMPANY_INFO_QUERY_KEY,
        queryFn: loadCompanyInfoRecords,
        retry: 0,
    });
    const companyInfo = companyRecords?.[0] || null;

    // Tab-Sichtbarkeit nach Permission
    const showVacationTab = permissions.canViewVacation;
    const showSwapsTab = permissions.canViewShifts;
    const showLegalTab = permissions.canViewSettings;
    const showSettingsTab = permissions.canViewSettings;
    const visibleTabCount = 5 + (showVacationTab ? 1 : 0) + (showSwapsTab ? 1 : 0) + (showLegalTab ? 1 : 0) + (showSettingsTab ? 1 : 0);
    const gridColsClass = { 4: 'grid-cols-4', 5: 'grid-cols-5', 6: 'grid-cols-6', 7: 'grid-cols-7', 8: 'grid-cols-8' }[visibleTabCount] || 'grid-cols-8';

    return (
        <div className="min-h-screen bg-background pb-24 md:pb-8">
            <div className="max-w-4xl mx-auto px-5 py-4 sm:py-6">
                {/* Header */}
                <div className="mb-4 sm:mb-6">
                    <h1 className="page-title">Mein Bereich</h1>
                    <p className="text-muted-foreground text-xs sm:text-sm mt-1">Profil, Urlaub und Schichttausch</p>
                </div>

                {/* Tabs */}
                <Tabs value={activeTab} onValueChange={(v) => { setActiveTab(v); setSearchParams({ tab: reverseTabMap[v] || v }); }} className="space-y-4 sm:space-y-6">
                    <TabsList className={`grid w-full ${gridColsClass} bg-card border border-border h-auto p-1`}>
                        <TabsTrigger value="profile" className="py-3 sm:py-2.5 text-xs sm:text-sm flex-col sm:flex-row gap-1">
                            <User className="w-5 h-5 sm:w-4 sm:h-4" />
                            <span className="hidden sm:inline">Profil</span>
                        </TabsTrigger>
                        {showVacationTab && (
                            <TabsTrigger value="vacation" className="py-3 sm:py-2.5 text-xs sm:text-sm flex-col sm:flex-row gap-1">
                                <Umbrella className="w-5 h-5 sm:w-4 sm:h-4" />
                                <span className="hidden sm:inline">Urlaub</span>
                            </TabsTrigger>
                        )}
                        {showSwapsTab && (
                            <TabsTrigger value="swaps" className="py-3 sm:py-2.5 text-xs sm:text-sm flex-col sm:flex-row gap-1">
                                <RepeatIcon className="w-5 h-5 sm:w-4 sm:h-4" />
                                <span className="hidden sm:inline">Tausch</span>
                            </TabsTrigger>
                        )}
                        <TabsTrigger value="notifications" className="py-3 sm:py-2.5 text-xs sm:text-sm flex-col sm:flex-row gap-1">
                            <Bell className="w-5 h-5 sm:w-4 sm:h-4" />
                            <span className="hidden sm:inline">Info</span>
                        </TabsTrigger>
                        <TabsTrigger value="card" className="py-3 sm:py-2.5 text-xs sm:text-sm flex-col sm:flex-row gap-1">
                            <QrCode className="w-5 h-5 sm:w-4 sm:h-4" />
                            <span className="hidden sm:inline">Karte</span>
                        </TabsTrigger>
                        <TabsTrigger value="data" className="py-3 sm:py-2.5 text-xs sm:text-sm flex-col sm:flex-row gap-1">
                            <Shield className="w-5 h-5 sm:w-4 sm:h-4" />
                            <span className="hidden sm:inline">Daten</span>
                        </TabsTrigger>
                        {showLegalTab && (
                            <TabsTrigger value="legal" className="py-3 sm:py-2.5 text-xs sm:text-sm flex-col sm:flex-row gap-1">
                                <Scale className="w-5 h-5 sm:w-4 sm:h-4" />
                                <span className="hidden sm:inline">Recht</span>
                            </TabsTrigger>
                        )}
                        {showSettingsTab && (
                            <TabsTrigger value="settings" className="py-3 sm:py-2.5 text-xs sm:text-sm flex-col sm:flex-row gap-1">
                                <Settings className="w-5 h-5 sm:w-4 sm:h-4" />
                                <span className="hidden sm:inline">Einstell.</span>
                            </TabsTrigger>
                        )}
                    </TabsList>

                    <TabsContent value="profile" className="space-y-0">
                        <MyProfilePage />
                    </TabsContent>

                    <TabsContent value="vacation" className="space-y-0">
                        <VacationPage />
                    </TabsContent>

                    <TabsContent value="swaps" className="space-y-0">
                        <div className="p-4 sm:p-6 rounded-lg bg-card border border-border">
                            <ShiftSwapSection />
                        </div>
                    </TabsContent>

                    <TabsContent value="notifications" className="space-y-0">
                        <NotificationSettingsPage />
                    </TabsContent>

                    <TabsContent value="card" className="space-y-0">
                        <div className="p-4 sm:p-6 rounded-lg bg-card border border-border">
                            <DigitalBusinessCard companyInfo={companyInfo} />
                        </div>
                    </TabsContent>

                    <TabsContent value="data" className="space-y-0">
                        <PrivacyCenter />
                    </TabsContent>

                    <TabsContent value="legal" className="space-y-0">
                        <LegalTabContent />
                    </TabsContent>

                    <TabsContent value="settings" className="space-y-0">
                        <PushStatusLine />
                        {permissions.canViewSettings && (
                            <Link to="/Documents" className="block mb-4">
                                <Card className="p-4 bg-card border-border flex items-center gap-3 card-pressable">
                                    <div className="w-10 h-10 rounded-xl bg-primary/20 flex items-center justify-center shrink-0">
                                        <FileText className="w-5 h-5 text-primary" />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-foreground">Dokumente</p>
                                        <p className="text-xs text-muted-foreground mt-0.5">Verträge, Nachweise &amp; Ablagen</p>
                                    </div>
                                    <ChevronRight className="w-4 h-4 text-muted-foreground ml-auto shrink-0" />
                                </Card>
                            </Link>
                        )}
                        <SettingsTabContent />
                    </TabsContent>
                </Tabs>
            </div>
        </div>
    );
}