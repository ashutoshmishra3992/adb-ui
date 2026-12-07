import {
  Activity,
  Power,
  RefreshCw,
  RotateCw,
  Settings,
  Smartphone,
  Terminal,
  Wifi,
} from 'lucide-react';
import type { AdbBinaryStatus, AdbDevice, Platform } from '../../shared/types';

interface TopBarProps {
  platform: Platform;
  binaryStatus: AdbBinaryStatus | null;
  devices: AdbDevice[];
  autoRefresh: boolean;
  refreshing: boolean;
  consoleOpen: boolean;
  commandCount: number;
  onToggleAutoRefresh: () => void;
  onManualRefresh: () => void;
  onOpenWireless: () => void;
  onOpenSettings: () => void;
  onStartServer: () => void;
  onKillServer: () => void;
  onRestartServer: () => void;
  onToggleConsole: () => void;
}

export function TopBar({
  platform,
  binaryStatus,
  devices,
  autoRefresh,
  refreshing,
  consoleOpen,
  commandCount,
  onToggleAutoRefresh,
  onManualRefresh,
  onOpenWireless,
  onOpenSettings,
  onStartServer,
  onKillServer,
  onRestartServer,
  onToggleConsole,
}: TopBarProps) {
  const isMac = platform === 'darwin';
  const onlineCount = devices.filter((d) => d.state === 'device').length;
  const pendingCount = devices.length - onlineCount;

  return (
    <header
      className={`app-drag flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 shadow-2xs ${
        isMac ? 'pl-20' : ''
      }`}
    >
      <div className="app-no-drag flex items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
            <Smartphone className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-slate-900">ADB UI</span>
        </div>

        {/* Connected Devices Count Pill */}
        <div className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100/80 px-2.5 py-1 text-xs">
          <span
            className={`h-2 w-2 rounded-full ${
              onlineCount > 0 ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.55)]' : 'bg-slate-400'
            }`}
          />
          <span className="font-semibold text-slate-900">{devices.length}</span>
          <span className="text-slate-600">{devices.length === 1 ? 'device' : 'devices'}</span>
          {pendingCount > 0 && (
            <span className="ml-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
              {pendingCount} attention
            </span>
          )}
        </div>

        {/* Binary Status */}
        <button
          type="button"
          onClick={onOpenSettings}
          title={binaryStatus?.path || binaryStatus?.error || 'Configure ADB executable'}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition ${
            binaryStatus?.available
              ? 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100'
              : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              binaryStatus?.available ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
          />
          <span className="max-w-36 truncate font-mono text-[11px]">
            {binaryStatus?.available ? `adb ${binaryStatus.version || 'ready'}` : 'ADB Not Found'}
          </span>
          <Settings className="h-3 w-3 text-slate-400" />
        </button>
      </div>

      {/* Global ADB Server & Discovery Controls */}
      <div className="app-no-drag flex items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenWireless}
          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-700 transition hover:bg-sky-100"
        >
          <Wifi className="h-3.5 w-3.5" />
          Wireless ADB
        </button>

        <div className="mx-1 h-4 w-px bg-slate-200" />

        <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100/70 p-0.5">
          <button
            type="button"
            onClick={onStartServer}
            title="adb start-server"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-white hover:text-emerald-700 hover:shadow-2xs"
          >
            <Activity className="h-3 w-3" />
            Start
          </button>
          <button
            type="button"
            onClick={onRestartServer}
            title="Restart ADB server (kill-server + start-server)"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-white hover:text-sky-700 hover:shadow-2xs"
          >
            <RotateCw className="h-3 w-3" />
            Restart
          </button>
          <button
            type="button"
            onClick={onKillServer}
            title="adb kill-server"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-white hover:text-rose-700 hover:shadow-2xs"
          >
            <Power className="h-3 w-3" />
            Kill
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleAutoRefresh}
          title={autoRefresh ? 'Auto-polling every 3s (click to pause)' : 'Auto-polling paused (click to resume)'}
          className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
            autoRefresh
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800'
          }`}
        >
          {autoRefresh ? 'Live' : 'Paused'}
        </button>

        <button
          type="button"
          onClick={onManualRefresh}
          title="Refresh connected devices"
          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
        </button>

        <button
          type="button"
          onClick={onToggleConsole}
          title="Toggle ADB Command Console"
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            consoleOpen
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Terminal className="h-3.5 w-3.5" />
          Console
          {commandCount > 0 && (
            <span className="rounded bg-slate-100 px-1.5 py-0.2 font-mono text-[10px] text-slate-700">
              {commandCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
}
