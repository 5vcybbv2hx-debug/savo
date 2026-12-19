import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useIncognito } from '@/components/money/IncognitoContext';
import { useCanSeeMoney } from '@/components/money/useCanSeeMoney';

/**
 * Kleines Auge für die Kopfzeile — schaltet alle Geldbeträge gemeinsam.
 * Wird nur Nutzern gezeigt, die Beträge sehen dürfen.
 */
export default function IncognitoToggle({ className }) {
    const canSeeMoney = useCanSeeMoney();
    const { hidden, toggle } = useIncognito();

    if (!canSeeMoney) return null;

    return (
        <button
            type="button"
            onClick={toggle}
            aria-pressed={hidden}
            aria-label={hidden ? 'Geldbeträge anzeigen' : 'Geldbeträge verbergen'}
            title={hidden ? 'Geldbeträge anzeigen' : 'Geldbeträge verbergen'}
            className={cn(
                'w-10 h-10 rounded-full bg-surface border border-border flex items-center justify-center',
                'text-foreground active:scale-95 transition-transform shrink-0',
                className
            )}
        >
            {hidden ? <Eye className="w-[18px] h-[18px]" /> : <EyeOff className="w-[18px] h-[18px]" />}
        </button>
    );
}