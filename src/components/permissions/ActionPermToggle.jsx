import React from 'react';
import { cn } from '@/lib/utils';

// ── Ja/Nein-Schalter für Einzelaktionen (canRedeemVouchers …) ─────────────────
// Speichert true/false in Employee.permissions bzw. RolePreset.permissions.
export default function ActionPermToggle({ permKey, value, onChange }) {
  const active = value === true || value === 'view' || value === 'edit';

  return (
    <div className="flex gap-1">
      <button
        onClick={() => onChange(permKey, false)}
        className={cn(
          'px-2 py-1 rounded text-[10px] font-medium transition-all min-h-[28px]',
          !active
            ? 'bg-muted text-muted-foreground ring-1 ring-border'
            : 'text-muted-foreground hover:bg-muted/60'
        )}
      >
        Nein
      </button>
      <button
        onClick={() => onChange(permKey, true)}
        className={cn(
          'px-2 py-1 rounded text-[10px] font-medium transition-all min-h-[28px]',
          active
            ? 'bg-status-ok/20 text-status-ok ring-1 ring-status-ok/40'
            : 'text-muted-foreground hover:bg-muted/60'
        )}
      >
        Ja
      </button>
    </div>
  );
}