import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useIncognito } from '@/components/money/IncognitoContext';
import { useCanSeeMoney } from '@/components/money/useCanSeeMoney';

/**
 * Eintrag „Inkognito-Modus" im Mehr-Menü.
 * Schaltet denselben Zustand wie das Auge in der Kopfzeile.
 */
export default function IncognitoSettingRow() {
    const canSeeMoney = useCanSeeMoney();
    const { hidden, toggle } = useIncognito();

    if (!canSeeMoney) return null;

    return (
        <button
            type="button"
            onClick={toggle}
            aria-pressed={hidden}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-secondary/60 active:bg-secondary transition-colors"
        >
            <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-secondary/60 text-foreground">
                {hidden ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
            </div>
            <div className="flex-1 min-w-0 text-left">
                <p className="text-sm font-semibold text-foreground">Inkognito-Modus</p>
                <p className="text-[11px] text-muted-foreground">
                    Geldbeträge {hidden ? 'verdeckt' : 'sichtbar'}
                </p>
            </div>
            <span className={cn(
                'chip shrink-0',
                hidden ? 'bg-primary/10 text-primary' : 'bg-secondary text-muted-foreground'
            )}>
                {hidden ? 'An' : 'Aus'}
            </span>
        </button>
    );
}