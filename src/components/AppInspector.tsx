import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Play,
  PowerOff,
  ScrollText,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { AppDetails, InstalledApp } from '../../shared/types';

interface AppInspectorProps {
  app: InstalledApp | null;
  details: AppDetails | null;
  loading: boolean;
  busyAction: string | null;
  onClose: () => void;
  onLaunch: () => void;
  onForceStop: () => void;
  onClearData: () => void;
  onUninstall: () => void;
  onToggleEnabled: (enabled: boolean) => void;
  onOpenSettings: () => void;
  onPullApk: () => void;
  onViewAppLogcat: () => void;
  onGrantPermission: (perm: string) => void;
  onRevokePermission: (perm: string) => void;
}

export function AppInspector({
  app,
  details,
  loading,
  busyAction,
  onClose,
  onLaunch,
  onForceStop,
  onClearData,
  onUninstall,
  onToggleEnabled,
  onOpenSettings,
  onPullApk,
  onViewAppLogcat,
  onGrantPermission,
  onRevokePermission,
}: AppInspectorProps) {
  const [permQuery, setPermQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const filteredPermissions = useMemo(() => {
    const perms = details?.permissions ?? [];
    if (!permQuery.trim()) return perms;
    const q = permQuery.toLowerCase();
    return perms.filter((p) => p.name.toLowerCase().includes(q));
  }, [details?.permissions, permQuery]);

  if (!app) {
    return (
      <aside className="flex w-88 shrink-0 flex-col items-center justify-center border-l border-slate-200 bg-white p-6 text-center">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-400">
          <FileCode2 className="h-5 w-5" />
        </div>
        <h3 className="text-xs font-semibold text-slate-800">No App Selected</h3>
        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
          Select an installed package from the list to inspect metadata, manage permissions, and run app ADB commands.
        </p>
      </aside>
    );
  }

  const isEnabled = details ? details.enabled : !app.isDisabled;

  const copyPackage = async () => {
    await navigator.clipboard.writeText(app.packageName);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <aside className="flex w-96 shrink-0 flex-col border-l border-slate-200 bg-white">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              App Inspector
            </span>
            {app.isSystem && (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                System
              </span>
            )}
            {!isEnabled && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                Disabled
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            <h3 className="truncate font-mono text-xs font-semibold text-slate-900" title={app.packageName}>
              {app.packageName}
            </h3>
            <button
              type="button"
              onClick={copyPackage}
              title="Copy package name"
              className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {/* Primary App Actions */}
        <div>
          <div className="mb-2 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            App ADB Commands
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!!busyAction}
              onClick={onLaunch}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-500 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              Launch App
            </button>
            <button
              type="button"
              disabled={!!busyAction}
              onClick={onForceStop}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
            >
              <Square className="h-3.5 w-3.5 text-amber-600" />
              Force Stop
            </button>
            <button
              type="button"
              disabled={!!busyAction}
              onClick={onViewAppLogcat}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <ScrollText className="h-3.5 w-3.5 text-sky-600" />
              App Logcat
            </button>
            <button
              type="button"
              disabled={!!busyAction}
              onClick={onOpenSettings}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
              App Info UI
            </button>
            <button
              type="button"
              disabled={!!busyAction}
              onClick={onPullApk}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-emerald-600" />
              Extract APK
            </button>
            <button
              type="button"
              disabled={!!busyAction}
              onClick={() => onToggleEnabled(!isEnabled)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <PowerOff className="h-3.5 w-3.5 text-amber-600" />
              {isEnabled ? 'Disable App' : 'Enable App'}
            </button>
            <button
              type="button"
              disabled={!!busyAction}
              onClick={onClearData}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Data
            </button>
            <button
              type="button"
              disabled={!!busyAction}
              onClick={onUninstall}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Uninstall
            </button>
          </div>
        </div>

        {/* Metadata */}
        <div>
          <div className="mb-2 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Package Metadata
          </div>
          {loading && !details ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
              Loading package details...
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80 rounded-xl border border-slate-200 bg-slate-50/60 text-xs">
              <MetaRow label="Version" value={details?.versionName ? `${details.versionName} (${details.versionCode || '?'})` : '—'} />
              <MetaRow
                label="SDK (Min / Target)"
                value={`${details?.minSdk || '?'} / ${details?.targetSdk || '?'}`}
              />
              <MetaRow label="UID" value={details?.uid || '—'} mono />
              <MetaRow label="Installer" value={details?.installerPackage || 'Side-loaded / Unknown'} mono />
              <MetaRow label="Main Activity" value={details?.mainActivity || '—'} mono />
              <MetaRow label="APK Path" value={details?.apkPath || app.apkPath} mono />
              <MetaRow label="Data Dir" value={details?.dataDir || '—'} mono />
              <MetaRow label="Updated" value={details?.lastUpdateTime || '—'} />
            </div>
          )}
        </div>

        {/* Permissions */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              Permissions ({details?.permissions.length ?? 0})
            </span>
          </div>

          <div className="relative mb-2">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={permQuery}
              onChange={(e) => setPermQuery(e.target.value)}
              placeholder="Filter permissions..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
            {filteredPermissions.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center text-[11px] text-slate-500">
                {loading ? 'Loading permissions...' : 'No matching permissions.'}
              </div>
            ) : (
              filteredPermissions.map((perm) => (
                <div
                  key={perm.name}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {perm.granted ? (
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      ) : perm.runtime ? (
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                      ) : (
                        <Shield className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      )}
                      <span className="truncate font-mono text-[11px] text-slate-800" title={perm.name}>
                        {perm.name.replace(/^android\.permission\./, '')}
                      </span>
                    </div>
                    <div className="mt-0.5 pl-5 text-[10px] text-slate-500">
                      {perm.runtime ? 'Runtime' : 'Install / Requested'} ·{' '}
                      <span className={perm.granted ? 'font-medium text-emerald-700' : 'text-slate-500'}>
                        {perm.granted ? 'Granted' : 'Denied'}
                      </span>
                    </div>
                  </div>

                  {perm.runtime && (
                    <button
                      type="button"
                      disabled={!!busyAction}
                      onClick={() =>
                        perm.granted ? onRevokePermission(perm.name) : onGrantPermission(perm.name)
                      }
                      className={`shrink-0 rounded-md border px-2 py-1 text-[10px] font-medium transition disabled:opacity-50 ${
                        perm.granted
                          ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      {perm.granted ? 'Revoke' : 'Grant'}
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}

function MetaRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 px-3 py-2">
      <span className="shrink-0 text-[11px] text-slate-500">{label}</span>
      <span
        className={`min-w-0 text-right text-[11px] break-all text-slate-800 ${mono ? 'font-mono' : ''}`}
        title={value}
      >
        {value}
      </span>
    </div>
  );
}
