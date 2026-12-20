import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import WusaRequestList from '@/components/requests/WusaRequestList';
import ReservationRequestList from '@/components/requests/ReservationRequestList';

/**
 * GaesteAnfragen — Eingang der Gästeseite (savo-lounge-club.de).
 * Zwei Listen: Wusa-Bestellungen und Tischreservierungen.
 */
export default function GaesteAnfragen() {
    const [params, setParams] = useSearchParams();
    const tab = params.get('tab') === 'reservation' ? 'reservation' : 'wusa';

    return (
        <div className="max-w-3xl mx-auto px-4 py-4 space-y-4">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Gäste-Anfragen</h1>
                    <p className="page-subtitle">Direkt von savo-lounge-club.de</p>
                </div>
            </div>

            <Tabs value={tab} onValueChange={(value) => setParams({ tab: value })}>
                <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="wusa">Wusa-Bestellungen</TabsTrigger>
                    <TabsTrigger value="reservation">Reservierungen</TabsTrigger>
                </TabsList>
                <TabsContent value="wusa" className="mt-3">
                    <WusaRequestList />
                </TabsContent>
                <TabsContent value="reservation" className="mt-3">
                    <ReservationRequestList />
                </TabsContent>
            </Tabs>
        </div>
    );
}