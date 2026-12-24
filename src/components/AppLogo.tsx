import { useState } from 'react';
import { Send } from 'lucide-react';
import type { CompanySettings } from '../shared/types.ts';

interface AppLogoProps {
  company: CompanySettings;
  compact?: boolean;
  className?: string;
}

export function AppLogo({ company, compact = false, className = '' }: AppLogoProps) {
  const [imgError, setImgError] = useState(false);
  const showLogo = Boolean(company.logoUrl) && !imgError;

  return (
    <div className={`inline-flex items-center gap-2.5 min-w-0 ${className}`}>
      <div
        className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center overflow-hidden"
        style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
      >
        {showLogo ? (
          <img
            src={company.logoUrl}
            alt={company.companyName}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <Send className="w-4 h-4" />
        )}
      </div>
      {!compact && (
        <span
          className="font-display font-semibold text-base tracking-tight truncate whitespace-nowrap"
          style={{ color: 'var(--text-primary)' }}
        >
          {company.companyName || 'RelayDesk'}
        </span>
      )}
    </div>
  );
}
