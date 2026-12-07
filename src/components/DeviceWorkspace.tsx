import {
  AlertTriangle,
  AppWindow,
  BatteryCharging,
  Camera,
  ChevronDown,
  Download,
  FolderUp,
  Globe,
  HardDrive,
  Home,
  Keyboard,
  Maximize2,
  PackagePlus,
  Pause,
  Play,
  Power,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  Send,
  Smartphone,
  Square,
  Terminal,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AdbDevice,
  CommandResult,
  DeviceDetails,
  DeviceKeyEvent,
  InstalledApp,
  LogcatEntry,
  LogcatLevel,
  RebootTarget,
} from '../../shared/types';

export type WorkspaceTab = 'apps' | 'logcat' | 'shell' | 'screenshot';
type AppFilter = 'all' | 'user' | 'system' | 'disabled';

interface DeviceWorkspaceProps {
  device: AdbDevice | null;
  details: DeviceDetails | null;
  loadingDetails: boolean;
  apps: InstalledApp[];
  loadingApps: boolean;
  selectedPackage: string | null;
  activeTab: WorkspaceTab;
  onChangeTab: (tab: WorkspaceTab) => void;
  onSelectApp: (app: InstalledApp) => void;
  onRefreshDevice: () => void;
  onInstallApk: () => void;
  onTakeScreenshot: () => void;
  screenshotUrl: string | null;
  takingScreenshot: boolean;
  onSaveScreenshot: () => void;
  onReboot: (target: RebootTarget) => void;
  onEnableTcpIp: () => void;
  onConnectIp: (ip: string) => void;
  onKeyEvent: (key: DeviceKeyEvent) => void;
  onSendText: (text: string) => Promise<void>;
  onOpenDeepLink: (url: string) => Promise<void>;
  onToggleStayAwake: (enabled: boolean) => Promise<void>;
  onQuickLaunchApp: (pkg: string) => void;
  onQuickForceStopApp: (pkg: string) => void;
  onRunShell: (cmd: string) => Promise<CommandResult>;
  onPushFile: (remoteDir: string) => Promise<void>;
  onPullFile: (remotePath: string) => Promise<void>;
  // Logcat props
  logcatLines: LogcatEntry[];
  logcatRunning: boolean;
  logcatPidFilter: { pid: string; packageName: string } | null;
  onStartLogcat: (pid?: string | null) => void;
  onStopLogcat: () => void;
  onClearLogcatBuffer: () => void;
  onClearDeviceLogcat: () => void;
  onClearPidFilter: () => void;
}

const LOG_LEVEL_STYLES: Record<LogcatLevel, string> = {
  V: 'text-slate-400',
  D: 'text-sky-600',
  I: 'text-emerald-700',
  W: 'text-amber-700',
  E: 'text-rose-600',
  F: 'text-rose-700 font-bold',
  S: 'text-slate-500',
  '?': 'text-slate-600',
};

const QUICK_SHELL_PRESETS = [
  { label: 'System Props', cmd: 'getprop | head -n 40' },
  { label: 'Storage (df)', cmd: 'df -h /data' },
  { label: 'Running Procs', cmd: 'ps -A -o PID,NAME' },
  { label: 'Network IP', cmd: 'ip addr show wlan0' },
  { label: 'Memory Info', cmd: 'dumpsys meminfo | head -n 35' },
  { label: 'Top Activity', cmd: 'dumpsys activity activities | grep -E "mResumedActivity|topResumedActivity"' },
];

export function DeviceWorkspace({
  device,
  details,
  loadingDetails,
  apps,
  loadingApps,
  selectedPackage,
  activeTab,
  onChangeTab,
  onSelectApp,
  onRefreshDevice,
  onInstallApk,
  onTakeScreenshot,
  screenshotUrl,
  takingScreenshot,
  onSaveScreenshot,
  onReboot,
  onEnableTcpIp,
  onConnectIp,
  onKeyEvent,
  onSendText,
  onOpenDeepLink,
  onToggleStayAwake,
  onQuickLaunchApp,
  onQuickForceStopApp,
  onRunShell,
  onPushFile,
  onPullFile,
  logcatLines,
  logcatRunning,
  logcatPidFilter,
  onStartLogcat,
  onStopLogcat,
  onClearLogcatBuffer,
  onClearDeviceLogcat,
  onClearPidFilter,
}: DeviceWorkspaceProps) {
  const [appSearch, setAppSearch] = useState('');
  const [appFilter, setAppFilter] = useState<AppFilter>('user');
  const [rebootMenuOpen, setRebootMenuOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [textToSend, setTextToSend] = useState('');
  const [deepLinkUrl, setDeepLinkUrl] = useState('');
  const [stayAwake, setStayAwake] = useState(false);

  const [shellInput, setShellInput] = useState('');
  const [shellHistory, setShellHistory] = useState<Array<{ cmd: string; result: CommandResult }>>([]);
  const [runningShell, setRunningShell] = useState(false);
  const [remotePushDir, setRemotePushDir] = useState('/sdcard/Download/');
  const [remotePullPath, setRemotePullPath] = useState('/sdcard/Download/');

  const [logSearch, setLogSearch] = useState('');
  const [minLogLevel, setMinLogLevel] = useState<LogcatLevel>('V');
  const [autoScroll, setAutoScroll] = useState(true);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  const appCounts = useMemo(() => {
    let user = 0;
    let system = 0;
    let disabled = 0;
    for (const a of apps) {
      if (a.isSystem) system += 1;
      else user += 1;
      if (a.isDisabled) disabled += 1;
    }
    return { all: apps.length, user, system, disabled };
  }, [apps]);

  const filteredApps = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    return apps.filter((a) => {
      if (appFilter === 'user' && a.isSystem) return false;
      if (appFilter === 'system' && !a.isSystem) return false;
      if (appFilter === 'disabled' && !a.isDisabled) return false;
      if (q && !a.packageName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [apps, appFilter, appSearch]);

  const filteredLogcat = useMemo(() => {
    const order: Record<LogcatLevel, number> = { V: 0, D: 1, I: 2, W: 3, E: 4, F: 5, S: 6, '?': 0 };
    const minRank = order[minLogLevel];
    const q = logSearch.trim().toLowerCase();
    return logcatLines.filter((entry) => {
      if (order[entry.level] < minRank) return false;
      if (q && !entry.raw.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [logcatLines, minLogLevel, logSearch]);

  useEffect(() => {
    if (autoScroll && activeTab === 'logcat') {
      logEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [filteredLogcat.length, autoScroll, activeTab]);

  if (!device) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center bg-slate-50/60 p-8 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-400 shadow-xs">
          <Smartphone className="h-7 w-7" />
        </div>
        <h2 className="text-base font-semibold text-slate-800">Select a Connected Device</h2>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
          Pick a device from the left sidebar to inspect device properties, run ADB device commands, browse
          installed applications, stream live Logcat, or capture screenshots.
        </p>
      </main>
    );
  }

  if (device.state !== 'device') {
    return (
      <main className="flex flex-1 flex-col items-center justify-center bg-slate-50/60 p-8 text-center">
        <div className="max-w-md rounded-2xl border border-amber-200 bg-white p-6 shadow-sm">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="text-sm font-semibold text-slate-900">
            Device is <span className="font-mono text-amber-700">{device.state}</span>
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            {device.state === 'unauthorized'
              ? 'Check your Android device screen and tap "Allow USB debugging" (optionally check "Always allow from this computer").'
              : device.state === 'offline'
                ? 'The device is currently unreachable by ADB. Try reconnecting the USB cable or restarting the ADB server.'
                : `Device ${device.serial} is currently in "${device.state}" state.`}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <button
              type="button"
              onClick={onRefreshDevice}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Re-check Status
            </button>
          </div>
        </div>
      </main>
    );
  }

  const handleShellSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = shellInput.trim();
    if (!cmd || runningShell) return;
    setRunningShell(true);
    try {
      const result = await onRunShell(cmd);
      setShellHistory((prev) => [{ cmd, result }, ...prev.slice(0, 29)]);
      setShellInput('');
    } finally {
      setRunningShell(false);
    }
  };

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-slate-50/60">
      {/* Device Overview Header & Device ADB Commands */}
      <section className="border-b border-slate-200 bg-white px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="truncate text-base font-semibold text-slate-900">
                {details ? `${details.manufacturer} ${details.model}` : device.model || device.serial}
              </h1>
              <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                {device.serial}
              </span>
              {loadingDetails && <RefreshCw className="h-3.5 w-3.5 animate-spin text-slate-400" />}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
              <span>
                Android <strong className="text-slate-800">{details?.androidVersion ?? '…'}</strong> (API{' '}
                {details?.sdkVersion ?? '…'})
              </span>
              <span>
                ABI: <strong className="font-mono text-slate-700">{details?.abi ?? '…'}</strong>
              </span>
              {details?.batteryLevel !== null && details?.batteryLevel !== undefined && (
                <span className="inline-flex items-center gap-1">
                  <BatteryCharging className="h-3.5 w-3.5 text-emerald-600" />
                  <strong className="text-slate-800">{details.batteryLevel}%</strong>
                  {details.batteryStatus && <span className="text-slate-400">({details.batteryStatus})</span>}
                </span>
              )}
              {details?.screenResolution && (
                <span>
                  Screen: <strong className="text-slate-700">{details.screenResolution}</strong>
                  {details.screenDensity ? ` · ${details.screenDensity}` : ''}
                </span>
              )}
              {details?.ipAddress && (
                <span className="inline-flex items-center gap-1 font-mono text-sky-700">
                  <Wifi className="h-3 w-3" />
                  {details.ipAddress}
                </span>
              )}
            </div>
          </div>

          {/* Device Quick ADB Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onInstallApk}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-500"
            >
              <PackagePlus className="h-3.5 w-3.5" />
              Install APK
            </button>

            <button
              type="button"
              disabled={takingScreenshot}
              onClick={onTakeScreenshot}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-50"
            >
              <Camera className="h-3.5 w-3.5 text-sky-600" />
              {takingScreenshot ? 'Capturing...' : 'Screenshot'}
            </button>

            <button
              type="button"
              onClick={() => setControlsOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium shadow-2xs transition ${
                controlsOpen
                  ? 'border-sky-300 bg-sky-50 text-sky-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Keyboard className="h-3.5 w-3.5" />
              Remote & Input
            </button>

            {device.connectionType === 'usb' && (
              <button
                type="button"
                onClick={onEnableTcpIp}
                title="Run adb tcpip 5555 so you can connect wirelessly"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs hover:bg-slate-50"
              >
                <Wifi className="h-3.5 w-3.5 text-sky-600" />
                Enable TCP/IP
              </button>
            )}

            {device.connectionType === 'usb' && details?.ipAddress && (
              <button
                type="button"
                onClick={() => onConnectIp(`${details.ipAddress}:5555`)}
                title={`adb connect ${details.ipAddress}:5555`}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100"
              >
                Connect {details.ipAddress}
              </button>
            )}

            {/* Reboot Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setRebootMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-2xs hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5 text-amber-600" />
                Reboot
                <ChevronDown className="h-3 w-3 opacity-60" />
              </button>
              {rebootMenuOpen && (
                <div
                  onMouseLeave={() => setRebootMenuOpen(false)}
                  className="absolute right-0 z-30 mt-1.5 w-44 rounded-xl border border-slate-200 bg-white p-1 shadow-xl"
                >
                  {(
                    [
                      ['system', 'Reboot System'],
                      ['recovery', 'Reboot Recovery'],
                      ['bootloader', 'Reboot Bootloader'],
                      ['fastboot', 'Reboot Fastboot'],
                    ] as Array<[RebootTarget, string]>
                  ).map(([target, label]) => (
                    <button
                      key={target}
                      type="button"
                      onClick={() => {
                        setRebootMenuOpen(false);
                        onReboot(target);
                      }}
                      className="flex w-full items-center rounded-lg px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onRefreshDevice}
              title="Refresh device info & installed apps"
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 shadow-2xs hover:bg-slate-50 hover:text-slate-900"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Collapsible Device Remote & Input Controls */}
        {controlsOpen && (
          <div className="mt-3.5 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                Keys:
              </span>
              <KeyBtn label="Back" icon={Undo2} onClick={() => onKeyEvent('KEYCODE_BACK')} />
              <KeyBtn label="Home" icon={Home} onClick={() => onKeyEvent('KEYCODE_HOME')} />
              <KeyBtn label="Recents" icon={Square} onClick={() => onKeyEvent('KEYCODE_APP_SWITCH')} />
              <KeyBtn label="Power" icon={Power} onClick={() => onKeyEvent('KEYCODE_POWER')} />
              <KeyBtn label="Vol +" icon={Volume2} onClick={() => onKeyEvent('KEYCODE_VOLUME_UP')} />
              <KeyBtn label="Vol -" icon={VolumeX} onClick={() => onKeyEvent('KEYCODE_VOLUME_DOWN')} />
              <div className="mx-1 h-4 w-px bg-slate-200" />
              <button
                type="button"
                onClick={async () => {
                  const next = !stayAwake;
                  setStayAwake(next);
                  await onToggleStayAwake(next);
                }}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                  stayAwake
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
                }`}
              >
                Stay Awake: {stayAwake ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!textToSend) return;
                  await onSendText(textToSend);
                  setTextToSend('');
                }}
                className="flex gap-1.5"
              >
                <input
                  type="text"
                  value={textToSend}
                  onChange={(e) => setTextToSend(e.target.value)}
                  placeholder="Type text onto focused device input..."
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!textToSend}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  <Send className="h-3 w-3" />
                  Send Text
                </button>
              </form>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!deepLinkUrl.trim()) return;
                  await onOpenDeepLink(deepLinkUrl.trim());
                }}
                className="flex gap-1.5"
              >
                <input
                  type="text"
                  value={deepLinkUrl}
                  onChange={(e) => setDeepLinkUrl(e.target.value)}
                  placeholder="Open URL / Deep Link (e.g. https://... or myapp://...)"
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!deepLinkUrl.trim()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  <Globe className="h-3 w-3" />
                  Open URI
                </button>
              </form>
            </div>
          </div>
        )}
      </section>

      {/* Workspace Navigation Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 bg-white px-5 pt-1.5">
        <TabButton
          active={activeTab === 'apps'}
          icon={AppWindow}
          label={`Installed Apps (${apps.length})`}
          onClick={() => onChangeTab('apps')}
        />
        <TabButton
          active={activeTab === 'logcat'}
          icon={ScrollText}
          label="Logcat"
          badge={logcatRunning ? 'LIVE' : undefined}
          onClick={() => onChangeTab('logcat')}
        />
        <TabButton
          active={activeTab === 'shell'}
          icon={Terminal}
          label="Shell & Files"
          onClick={() => onChangeTab('shell')}
        />
        <TabButton
          active={activeTab === 'screenshot'}
          icon={Maximize2}
          label="Screenshot"
          onClick={() => onChangeTab('screenshot')}
        />
      </div>

      {/* Tab Content */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {activeTab === 'apps' && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/70 px-5 py-3">
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                {(
                  [
                    ['user', `User (${appCounts.user})`],
                    ['all', `All (${appCounts.all})`],
                    ['system', `System (${appCounts.system})`],
                    ['disabled', `Disabled (${appCounts.disabled})`],
                  ] as Array<[AppFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAppFilter(key)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      appFilter === key
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="relative w-64">
                <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={appSearch}
                  onChange={(e) => setAppSearch(e.target.value)}
                  placeholder="Search package name..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3">
              {loadingApps && apps.length === 0 ? (
                <div className="flex h-40 items-center justify-center text-xs text-slate-500">
                  Loading installed applications...
                </div>
              ) : filteredApps.length === 0 ? (
                <div className="flex h-40 flex-col items-center justify-center text-xs text-slate-500">
                  No applications match your filter.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredApps.map((app) => {
                    const selected = app.packageName === selectedPackage;
                    return (
                      <div
                        key={app.packageName}
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectApp(app)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectApp(app);
                          }
                        }}
                        className={`group flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition ${
                          selected
                            ? 'border-emerald-500 bg-emerald-50/60 shadow-2xs ring-1 ring-emerald-500/20'
                            : 'border-slate-200/80 bg-white hover:border-slate-300 hover:shadow-2xs'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-mono text-xs font-medium text-slate-900">
                              {app.packageName}
                            </span>
                            {app.isSystem && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                system
                              </span>
                            )}
                            {app.isDisabled && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                                disabled
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[10px] text-slate-400">
                            {app.apkPath}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1 opacity-0 transition group-hover:opacity-100">
                          <button
                            type="button"
                            title="Launch app"
                            onClick={(e) => {
                              e.stopPropagation();
                              onQuickLaunchApp(app.packageName);
                            }}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-emerald-600 shadow-2xs hover:bg-emerald-50"
                          >
                            <Play className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title="Force stop app"
                            onClick={(e) => {
                              e.stopPropagation();
                              onQuickForceStopApp(app.packageName);
                            }}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-amber-600 shadow-2xs hover:bg-amber-50"
                          >
                            <Square className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'logcat' && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-5 py-2.5">
              <div className="flex items-center gap-2">
                {logcatRunning ? (
                  <button
                    type="button"
                    onClick={onStopLogcat}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                  >
                    <Pause className="h-3.5 w-3.5" />
                    Stop Stream
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onStartLogcat(logcatPidFilter?.pid ?? null)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-500"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Start Logcat
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClearLogcatBuffer}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Clear View
                </button>
                <button
                  type="button"
                  onClick={onClearDeviceLogcat}
                  title="adb logcat -c"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear Device Ring
                </button>

                {logcatPidFilter && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-medium text-sky-800">
                    PID {logcatPidFilter.pid} ({logcatPidFilter.packageName})
                    <button
                      type="button"
                      onClick={onClearPidFilter}
                      className="font-bold hover:text-sky-950"
                    >
                      ×
                    </button>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={minLogLevel}
                  onChange={(e) => setMinLogLevel(e.target.value as LogcatLevel)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none"
                >
                  <option value="V">Verbose (V+)</option>
                  <option value="D">Debug (D+)</option>
                  <option value="I">Info (I+)</option>
                  <option value="W">Warn (W+)</option>
                  <option value="E">Error (E+)</option>
                </select>

                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Filter tag or message..."
                  className="w-48 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />

                <label className="flex items-center gap-1.5 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={autoScroll}
                    onChange={(e) => setAutoScroll(e.target.checked)}
                    className="rounded border-slate-300 bg-white text-emerald-600"
                  />
                  Auto-scroll
                </label>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto bg-white p-3 font-mono text-[11px] leading-5">
              {filteredLogcat.length === 0 ? (
                <div className="flex h-full items-center justify-center text-slate-400">
                  {logcatRunning ? 'Waiting for log entries...' : 'Click "Start Logcat" to stream live logs.'}
                </div>
              ) : (
                filteredLogcat.map((line) => (
                  <div key={line.id} className="flex gap-2 rounded px-1.5 py-0.5 hover:bg-slate-50">
                    {line.timestamp ? (
                      <>
                        <span className="shrink-0 text-slate-400">{line.timestamp}</span>
                        <span className={`w-4 shrink-0 text-center font-semibold ${LOG_LEVEL_STYLES[line.level]}`}>
                          {line.level}
                        </span>
                        <span className="w-36 shrink-0 truncate font-medium text-sky-700" title={line.tag}>
                          {line.tag}
                        </span>
                        <span className={`min-w-0 flex-1 break-all ${LOG_LEVEL_STYLES[line.level]}`}>
                          {line.message}
                        </span>
                      </>
                    ) : (
                      <span className="break-all text-slate-600">{line.raw}</span>
                    )}
                  </div>
                ))
              )}
              <div ref={logEndRef} />
            </div>
          </div>
        )}

        {activeTab === 'shell' && (
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
            {/* File Transfer Card */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-800">
                <HardDrive className="h-4 w-4 text-sky-600" />
                Device File Transfer (Push / Pull)
              </div>
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={remotePushDir}
                    onChange={(e) => setRemotePushDir(e.target.value)}
                    placeholder="/sdcard/Download/"
                    className="flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-900 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => onPushFile(remotePushDir)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs hover:bg-slate-50"
                  >
                    <FolderUp className="h-3.5 w-3.5 text-emerald-600" />
                    Push File
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={remotePullPath}
                    onChange={(e) => setRemotePullPath(e.target.value)}
                    placeholder="/sdcard/Download/file.txt"
                    className="flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-900 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => onPullFile(remotePullPath)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5 text-sky-600" />
                    Pull File
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive ADB Shell Runner */}
            <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <Terminal className="h-4 w-4 text-emerald-600" />
                  ADB Shell Runner
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_SHELL_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={async () => {
                        setRunningShell(true);
                        try {
                          const result = await onRunShell(preset.cmd);
                          setShellHistory((prev) => [{ cmd: preset.cmd, result }, ...prev.slice(0, 29)]);
                        } finally {
                          setRunningShell(false);
                        }
                      }}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={handleShellSubmit} className="mb-3 flex gap-2">
                <div className="flex flex-1 items-center rounded-lg border border-slate-300 bg-slate-50 px-3 focus-within:border-emerald-500 focus-within:bg-white">
                  <span className="mr-2 font-mono text-xs font-semibold text-emerald-700">$ adb shell</span>
                  <input
                    type="text"
                    value={shellInput}
                    onChange={(e) => setShellInput(e.target.value)}
                    placeholder="ls -la /sdcard"
                    className="flex-1 bg-transparent py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={runningShell || !shellInput.trim()}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-500 disabled:opacity-50"
                >
                  {runningShell ? 'Running...' : 'Execute'}
                </button>
              </form>

              <div className="flex-1 space-y-2.5 overflow-y-auto">
                {shellHistory.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    Run any <span className="font-mono text-slate-600">adb shell</span> command on {device.serial} or
                    click a preset above.
                  </div>
                ) : (
                  shellHistory.map((item, idx) => (
                    <div key={`${item.cmd}-${idx}`} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="mb-1.5 flex items-center justify-between text-[11px]">
                        <span className="font-mono font-semibold text-emerald-700">$ adb shell {item.cmd}</span>
                        <span className="font-mono text-slate-500">
                          exit {item.result.exitCode} · {item.result.durationMs}ms
                        </span>
                      </div>
                      {(item.result.stdout || item.result.stderr) && (
                        <pre className="max-h-60 overflow-auto font-mono text-[11px] whitespace-pre-wrap text-slate-800">
                          {[item.result.stdout, item.result.stderr].filter(Boolean).join('\n')}
                        </pre>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'screenshot' && (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center p-6">
            <div className="mb-4 flex items-center gap-2">
              <button
                type="button"
                disabled={takingScreenshot}
                onClick={onTakeScreenshot}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-500 disabled:opacity-50"
              >
                <Camera className="h-3.5 w-3.5" />
                {takingScreenshot ? 'Capturing...' : screenshotUrl ? 'Retake Screenshot' : 'Capture Screenshot'}
              </button>
              {screenshotUrl && (
                <button
                  type="button"
                  onClick={onSaveScreenshot}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 shadow-2xs hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Save PNG
                </button>
              )}
            </div>

            {screenshotUrl ? (
              <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                <img
                  src={screenshotUrl}
                  alt={`Screenshot of ${device.serial}`}
                  className="max-h-full max-w-full rounded-lg object-contain shadow-md"
                />
              </div>
            ) : (
              <div className="flex h-64 w-full max-w-md flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white text-center">
                <Camera className="mb-2 h-8 w-8 text-slate-300" />
                <p className="text-xs text-slate-500">No screenshot captured yet for this session.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

function TabButton({
  active,
  icon: Icon,
  label,
  badge,
  onClick,
}: {
  active: boolean;
  icon: typeof AppWindow;
  label: string;
  badge?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2 text-xs font-medium transition ${
        active
          ? 'border-emerald-600 text-emerald-700'
          : 'border-transparent text-slate-500 hover:text-slate-900'
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      <span>{label}</span>
      {badge && (
        <span className="rounded bg-emerald-100 px-1.5 py-0.2 text-[9px] font-bold text-emerald-700">
          {badge}
        </span>
      )}
    </button>
  );
}

function KeyBtn({
  label,
  icon: Icon,
  onClick,
}: {
  label: string;
  icon: typeof Home;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-2xs hover:bg-slate-100 hover:text-slate-900"
    >
      <Icon className="h-3 w-3" />
      {label}
    </button>
  );
}
