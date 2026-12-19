import { Eye, EyeOff } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { SAVO_BLUE } from '@/lib/cockpitMetrics';
import { cn } from '@/lib/utils';

/**
 * KPI-Kachel — ruhige Card, SAVO-Blau als einziger Akzent.
 * Optional: `masked` + `onToggleMask` blenden den Wert als „•••• €" aus
 * (Auge-Symbol daneben, Zustand nur im Speicher — nach Neuladen wieder verdeckt).
 */
export default function CockpitKpiCard({ label, value, sub, icon: Icon, prominent = false, masked = false, onToggleMask = null }) {
    return (
        <Card
            className={cn('p-4 md:p-5', prominent && 'p-5 md:p-6 border-2')}
            style={prominent ? { borderColor: SAVO_BLUE } : undefined}
        >
            <div className="flex items-start justify-between gap-3">
                <p className="text-[13.5px] font-medium text-foreground tracking-tight text-muted-foreground">{label}</p>
                {Icon && <Icon className="w-4 h-4 shrink-0" style={{ color: SAVO_BLUE }} />}
            </div>

            <div className="flex items-center gap-2 mt-2">
                <p
                    className={cn(
                        'font-bold leading-tight',
                        prominent ? 'text-3xl md:text-4xl' : 'text-xl md:text-2xl'
                    )}
                    style={prominent ? { color: SAVO_BLUE } : undefined}
                >
                    {masked ? '•••• €' : value}
                </p>
                {onToggleMask && (
                    <button
                        type="button"
                        onClick={onToggleMask}
                        aria-label={masked ? 'Betrag anzeigen' : 'Betrag verbergen'}
                        title={masked ? 'Betrag anzeigen' : 'Betrag verbergen'}
                        className="shrink-0 rounded-md p-1 text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-colors"
                    >
                        {masked ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    </button>
                )}
            </div>

            {sub && (
                <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                    {sub}
                </div>
            )}
        </Card>
    );
}