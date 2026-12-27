import React, { useState } from 'react';
import { useApp } from '../context/AppContext';

export function InitializingScreen() {
  const { publicSite, workspace, activeBusiness } = useApp();
  const [logoFailed, setLogoFailed] = useState(false);

  const settings = publicSite?.settings || workspace?.settings;
  const logoSrc =
    settings?.logoUrl ||
    activeBusiness?.logoUrl ||
    `/api/public/global-logo?v=${encodeURIComponent(settings?.logoUpdatedAt || '1')}`;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6 text-center">
      <div className="flex flex-col items-center gap-5 max-w-sm">
        <div className="relative flex size-20 items-center justify-center rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
          {!logoFailed ? (
            <img
              src={logoSrc}
              alt="G'GAP Tech logo"
              onError={() => setLogoFailed(true)}
              className="size-full object-contain p-2"
            />
          ) : (
            <div className="flex size-full items-center justify-center bg-[#1b5e3a] text-3xl font-bold text-[#c8f542]">
              G
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            G&apos;GAP Tech <span className="text-primary">...</span>
          </h1>
          <p className="text-sm font-medium text-muted-foreground">
            Initializing
          </p>
        </div>

        <div className="h-1.5 w-48 overflow-hidden rounded-full bg-secondary">
          <div className="h-full w-1/2 rounded-full bg-primary animate-pulse" />
        </div>
      </div>
    </div>
  );
}
