import { cn } from '@/lib/utils';
import { useIncognito } from '@/components/money/IncognitoContext';

/** „1.234,56 €" — deutsche Formatierung, ohne Währungszeichen-Logik. */
export function formatEuro(value, decimals = 2) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '–';
    return `${n.toLocaleString('de-DE', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
    })} €`;
}

/**
 * Für Stellen ohne JSX (Tooltip-Titel, aria-label, Chart-Beschriftung):
 * liefert „1.234,56 €" oder „•••• €".
 */
export function useMoneyText() {
    const { hidden } = useIncognito();
    return (value, decimals = 2) => (hidden ? '•••• €' : formatEuro(value, decimals));
}

/**
 * Einzige Stelle, an der ein Geldbetrag gerendert wird.
 *
 * Ist der Inkognito-Modus an, zeigt jede Instanz „•••• €".
 * Prozente, Stückzahlen und Stunden laufen nicht hier durch und bleiben sichtbar.
 *
 *   <Money value={1234.5} />
 *   <Money value={-12} signed />
 *   <Money value={4.9} decimals={2} className="font-semibold" />
 */
export default function Money({
    value,
    decimals = 2,
    signed = false,
    className,
    as: Tag = 'span',
    ...rest
}) {
    const { hidden } = useIncognito();
    const n = Number(value) || 0;

    if (hidden) {
        return (
            <Tag className={cn('tabular-nums', className)} {...rest}>
                •••• €
            </Tag>
        );
    }

    const text = `${signed && n > 0 ? '+' : ''}${formatEuro(n, decimals)}`;
    return (
        <Tag className={cn('tabular-nums', className)} {...rest}>
            {text}
        </Tag>
    );
}