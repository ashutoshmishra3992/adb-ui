import { CheckCircle2, XCircle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AdbBinaryStatus,
  AdbDevice,
  AppDetails,
  CommandLogEntry,
  CommandResult,
  DeviceDetails,
  DeviceKeyEvent,
  InstalledApp,
  LogcatEntry,
  RebootTarget,
} from '../shared/types';
import { AppInspector } from './components/AppInspector';
import { CommandConsole } from './components/CommandConsole';
import { DeviceSidebar } from './components/DeviceSidebar';
import { DeviceWorkspace, type WorkspaceTab } from './components/DeviceWorkspace';
import { AdbSettingsModal, ConfirmModal, WirelessModal } from './components/Modals';
import { TopBar } from './components/TopBar';

interface ToastMessage {
  id: number;
  ok: boolean;
  text: string;
}

interface PendingConfirm {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  extraCheckboxLabel?: string;
  onConfirm: (extraChecked: boolean) => Promise<void>;
}

const MAX_LOGCAT_LINES = 2000;

export function App() {
  const platform = useMemo(() => window.adbApi.getPlatform(), []);
  const [binaryStatus, setBinaryStatus] = useState<AdbBinaryStatus | null>(null);
  const [devices, setDevices] = useState<AdbDevice[]>([]);
  const [selectedSerial, setSelectedSerial] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [deviceDetails, setDeviceDetails] = useState<DeviceDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [apps, setApps] = useState<InstalledApp[]>([]);
  const [loadingApps, setLoadingApps] = useState(false);

  const [selectedApp, setSelectedApp] = useState<InstalledApp | null>(null);
  const [appDetails, setAppDetails] = useState<AppDetails | null>(null);
  const [loadingAppDetails, setLoadingAppDetails] = useState(false);
  const [busyAppAction, setBusyAppAction] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('apps');
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [takingScreenshot, setTakingScreenshot] = useState(false);

  const [logcatLines, setLogcatLines] = useState<LogcatEntry[]>([]);
  const [logcatRunning, setLogcatRunning] = useState(false);
  const [logcatPidFilter, setLogcatPidFilter] = useState<{ pid: string; packageName: string } | null>(null);

  const [commandLogs, setCommandLogs] = useState<CommandLogEntry[]>([]);
  const [consoleOpen, setConsoleOpen] = useState(false);

  const [wirelessOpen, setWirelessOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<PendingConfirm | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastIdRef = useRef(0);

  const pushToast = useCallback((ok: boolean, text: string) => {
    toastIdRef.current += 1;
    const id = toastIdRef.current;
    setToasts((prev) => [...prev.slice(-3), { id, ok, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  const notifyCommandResult = useCallback(
    (res: CommandResult | null, successFallback: string) => {
      if (!res) return;
      if (res.success) {
        const msg = res.stdout.split(/\r?\n/).find(Boolean) || successFallback;
        pushToast(true, msg);
      } else {
        const msg = res.stderr || res.stdout || `Command failed (exit ${res.exitCode})`;
        pushToast(false, msg);
      }
    },
    [pushToast]
  );

  const selectedDevice = useMemo(
    () => devices.find((d) => d.serial === selectedSerial) ?? null,
    [devices, selectedSerial]
  );

  const refreshDevices = useCallback(async () => {
    setRefreshing(true);
    try {
      const { devices: list } = await window.adbApi.listDevices();
      setDevices(list);
      setSelectedSerial((current) => {
        if (current && list.some((d) => d.serial === current)) {
          return current;
        }
        const firstReady = list.find((d) => d.state === 'device');
        return firstReady?.serial ?? list[0]?.serial ?? null;
      });
    } finally {
      setRefreshing(false);
    }
  }, []);

  const loadDeviceContext = useCallback(async (serial: string) => {
    setLoadingDetails(true);
    setLoadingApps(true);
    try {
      const [details, pkgList] = await Promise.all([
        window.adbApi.getDeviceDetails(serial),
        window.adbApi.listApps(serial),
      ]);
      setDeviceDetails(details);
      setApps(pkgList);
    } catch (err) {
      pushToast(false, err instanceof Error ? err.message : 'Failed to load device details');
    } finally {
      setLoadingDetails(false);
      setLoadingApps(false);
    }
  }, [pushToast]);

  const loadAppContext = useCallback(async (serial: string, packageName: string) => {
    setLoadingAppDetails(true);
    try {
      const details = await window.adbApi.getAppDetails(serial, packageName);
      setAppDetails(details);
    } catch {
      setAppDetails(null);
    } finally {
      setLoadingAppDetails(false);
    }
  }, []);

  // Initial bootstrap & IPC subscriptions
  useEffect(() => {
    window.adbApi.getBinaryStatus().then((status) => {
      setBinaryStatus(status);
      if (!status.available) {
        setSettingsOpen(true);
      }
    });
    window.adbApi.getCommandLogs().then(setCommandLogs);
    refreshDevices();

    const unsubCmd = window.adbApi.onCommandLog((entry) => {
      setCommandLogs((prev) => [entry, ...prev].slice(0, 300));
    });
    const unsubLogBatch = window.adbApi.onLogcatBatch((batch) => {
      setLogcatLines((prev) => {
        const next = [...prev, ...batch];
        return next.length > MAX_LOGCAT_LINES ? next.slice(next.length - MAX_LOGCAT_LINES) : next;
      });
    });
    const unsubLogState = window.adbApi.onLogcatState((state) => {
      setLogcatRunning(state.running);
      if (state.error) {
        pushToast(false, `Logcat: ${state.error}`);
      }
    });

    return () => {
      unsubCmd();
      unsubLogBatch();
      unsubLogState();
    };
  }, [refreshDevices, pushToast]);

  // Periodic device polling
  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      refreshDevices();
    }, 3000);
    return () => clearInterval(timer);
  }, [autoRefresh, refreshDevices]);

  // Load device details & apps when selected device changes or becomes ready
  const selectedDeviceState = selectedDevice?.state;
  useEffect(() => {
    setSelectedApp(null);
    setAppDetails(null);
    setScreenshotUrl(null);
    setLogcatLines([]);
    setLogcatPidFilter(null);
    window.adbApi.stopLogcat();

    if (selectedSerial && selectedDeviceState === 'device') {
      loadDeviceContext(selectedSerial);
    } else {
      setDeviceDetails(null);
      setApps([]);
    }
  }, [selectedSerial, selectedDeviceState, loadDeviceContext]);

  // Load selected app details
  useEffect(() => {
    if (selectedSerial && selectedDeviceState === 'device' && selectedApp) {
      loadAppContext(selectedSerial, selectedApp.packageName);
    } else {
      setAppDetails(null);
    }
  }, [selectedSerial, selectedDeviceState, selectedApp, loadAppContext]);

  const handleStartServer = async () => {
    const res = await window.adbApi.startServer();
    notifyCommandResult(res, 'ADB server started');
    await refreshDevices();
  };

  const handleRestartServer = async () => {
    const res = await window.adbApi.restartServer();
    notifyCommandResult(res, 'ADB server restarted');
    await refreshDevices();
  };

  const handleKillServer = () => {
    setConfirmState({
      title: 'Kill ADB Server?',
      description:
        'This runs `adb kill-server`, terminating the local ADB daemon and disconnecting active USB/Wi-Fi sessions until restarted.',
      confirmLabel: 'Kill Server',
      danger: true,
      onConfirm: async () => {
        const res = await window.adbApi.killServer();
        notifyCommandResult(res, 'ADB server stopped');
        setDevices([]);
      },
    });
  };

  const handleInstallApk = async () => {
    if (!selectedSerial) return;
    const res = await window.adbApi.installApk(selectedSerial, undefined, { replace: true });
    if (res) {
      notifyCommandResult(res, 'APK installed successfully');
      await loadDeviceContext(selectedSerial);
    }
  };

  const handleTakeScreenshot = async () => {
    if (!selectedSerial) return;
    setTakingScreenshot(true);
    try {
      const res = await window.adbApi.takeScreenshot(selectedSerial);
      if (res.success && res.dataUrl) {
        setScreenshotUrl(res.dataUrl);
        setActiveTab('screenshot');
        pushToast(true, `Screenshot captured (${res.durationMs}ms)`);
      } else {
        pushToast(false, res.error || 'Screenshot failed');
      }
    } finally {
      setTakingScreenshot(false);
    }
  };

  const handleSaveScreenshot = async () => {
    if (!screenshotUrl || !selectedSerial) return;
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const res = await window.adbApi.saveScreenshot(screenshotUrl, `screenshot-${selectedSerial}-${timestamp}.png`);
    if (res.saved) {
      pushToast(true, `Saved screenshot to ${res.filePath}`);
    }
  };

  const handleReboot = (target: RebootTarget) => {
    if (!selectedSerial) return;
    setConfirmState({
      title: `Reboot Device (${target})?`,
      description: `This will run \`adb -s ${selectedSerial} reboot${target === 'system' ? '' : ` ${target}`}\`.`,
      confirmLabel: `Reboot ${target}`,
      danger: true,
      onConfirm: async () => {
        const res = await window.adbApi.rebootDevice(selectedSerial, target);
        notifyCommandResult(res, `Rebooting into ${target}`);
        await refreshDevices();
      },
    });
  };

  const runAppAction = async (actionKey: string, fn: () => Promise<CommandResult | null>, successText: string, reloadApps = false) => {
    if (!selectedSerial || !selectedApp) return;
    setBusyAppAction(actionKey);
    try {
      const res = await fn();
      notifyCommandResult(res, successText);
      if (reloadApps) {
        await loadDeviceContext(selectedSerial);
      } else {
        await loadAppContext(selectedSerial, selectedApp.packageName);
      }
    } finally {
      setBusyAppAction(null);
    }
  };

  const handleClearAppData = () => {
    if (!selectedSerial || !selectedApp) return;
    const pkg = selectedApp.packageName;
    setConfirmState({
      title: 'Clear App Data?',
      description: `This runs \`pm clear ${pkg}\`, erasing all user data, accounts, databases, and caches for this app.`,
      confirmLabel: 'Clear Data',
      danger: true,
      onConfirm: async () => {
        await runAppAction('clear', () => window.adbApi.clearAppData(selectedSerial, pkg), `Cleared data for ${pkg}`);
      },
    });
  };

  const handleUninstallApp = () => {
    if (!selectedSerial || !selectedApp) return;
    const pkg = selectedApp.packageName;
    setConfirmState({
      title: 'Uninstall Application?',
      description: `Uninstall ${pkg} from ${selectedSerial}?`,
      confirmLabel: 'Uninstall',
      danger: true,
      extraCheckboxLabel: 'Keep app data and cache directories (-k)',
      onConfirm: async (keepData) => {
        setBusyAppAction('uninstall');
        try {
          const res = await window.adbApi.uninstallApp(selectedSerial, pkg, keepData);
          notifyCommandResult(res, `Uninstalled ${pkg}`);
          if (res.success) {
            setSelectedApp(null);
            setAppDetails(null);
            await loadDeviceContext(selectedSerial);
          }
        } finally {
          setBusyAppAction(null);
        }
      },
    });
  };

  const handleViewAppLogcat = async () => {
    if (!selectedSerial || !selectedApp) return;
    const pkg = selectedApp.packageName;
    const pid = await window.adbApi.getAppPid(selectedSerial, pkg);
    setLogcatLines([]);
    setActiveTab('logcat');
    if (pid) {
      setLogcatPidFilter({ pid, packageName: pkg });
      await window.adbApi.startLogcat(selectedSerial, pid);
      pushToast(true, `Streaming Logcat for ${pkg} (PID ${pid})`);
    } else {
      setLogcatPidFilter(null);
      await window.adbApi.startLogcat(selectedSerial, null);
      pushToast(false, `${pkg} is not currently running — showing full device Logcat`);
    }
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-50 text-slate-900">
      <TopBar
        platform={platform}
        binaryStatus={binaryStatus}
        devices={devices}
        autoRefresh={autoRefresh}
        refreshing={refreshing}
        consoleOpen={consoleOpen}
        commandCount={commandLogs.length}
        onToggleAutoRefresh={() => setAutoRefresh((v) => !v)}
        onManualRefresh={refreshDevices}
        onOpenWireless={() => setWirelessOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onStartServer={handleStartServer}
        onKillServer={handleKillServer}
        onRestartServer={handleRestartServer}
        onToggleConsole={() => setConsoleOpen((v) => !v)}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <DeviceSidebar
          devices={devices}
          selectedSerial={selectedSerial}
          onSelectDevice={setSelectedSerial}
          onDisconnectWifi={async (serial) => {
            const res = await window.adbApi.disconnectWireless(serial);
            notifyCommandResult(res, `Disconnected ${serial}`);
            await refreshDevices();
          }}
          onOpenWireless={() => setWirelessOpen(true)}
        />

        <DeviceWorkspace
          device={selectedDevice}
          details={deviceDetails}
          loadingDetails={loadingDetails}
          apps={apps}
          loadingApps={loadingApps}
          selectedPackage={selectedApp?.packageName ?? null}
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          onSelectApp={setSelectedApp}
          onRefreshDevice={() => {
            refreshDevices();
            if (selectedSerial && selectedDeviceState === 'device') {
              loadDeviceContext(selectedSerial);
            }
          }}
          onInstallApk={handleInstallApk}
          onTakeScreenshot={handleTakeScreenshot}
          screenshotUrl={screenshotUrl}
          takingScreenshot={takingScreenshot}
          onSaveScreenshot={handleSaveScreenshot}
          onReboot={handleReboot}
          onEnableTcpIp={async () => {
            if (!selectedSerial) return;
            const res = await window.adbApi.enableTcpIp(selectedSerial, 5555);
            notifyCommandResult(res, 'TCP/IP mode enabled on port 5555');
          }}
          onConnectIp={async (ip) => {
            const res = await window.adbApi.connectWireless(ip);
            notifyCommandResult(res, `Connected to ${ip}`);
            await refreshDevices();
          }}
          onKeyEvent={async (key: DeviceKeyEvent) => {
            if (!selectedSerial) return;
            const res = await window.adbApi.sendKeyEvent(selectedSerial, key);
            if (!res.success) notifyCommandResult(res, '');
          }}
          onSendText={async (text) => {
            if (!selectedSerial) return;
            const res = await window.adbApi.sendText(selectedSerial, text);
            notifyCommandResult(res, 'Text sent to device');
          }}
          onOpenDeepLink={async (url) => {
            if (!selectedSerial) return;
            const res = await window.adbApi.openDeepLink(selectedSerial, url);
            notifyCommandResult(res, `Opened ${url}`);
          }}
          onToggleStayAwake={async (enabled) => {
            if (!selectedSerial) return;
            const res = await window.adbApi.setStayAwake(selectedSerial, enabled);
            notifyCommandResult(res, `Stay awake ${enabled ? 'enabled' : 'disabled'}`);
          }}
          onQuickLaunchApp={async (pkg) => {
            if (!selectedSerial) return;
            const res = await window.adbApi.launchApp(selectedSerial, pkg);
            notifyCommandResult(res, `Launched ${pkg}`);
          }}
          onQuickForceStopApp={async (pkg) => {
            if (!selectedSerial) return;
            const res = await window.adbApi.forceStopApp(selectedSerial, pkg);
            notifyCommandResult(res, `Force-stopped ${pkg}`);
          }}
          onRunShell={(cmd) => window.adbApi.runShellCommand(selectedSerial!, cmd)}
          onPushFile={async (remoteDir) => {
            if (!selectedSerial) return;
            const res = await window.adbApi.pushFile(selectedSerial, remoteDir);
            notifyCommandResult(res, `Pushed file to ${remoteDir}`);
          }}
          onPullFile={async (remotePath) => {
            if (!selectedSerial) return;
            const res = await window.adbApi.pullFile(selectedSerial, remotePath);
            notifyCommandResult(res, `Pulled ${remotePath}`);
          }}
          logcatLines={logcatLines}
          logcatRunning={logcatRunning}
          logcatPidFilter={logcatPidFilter}
          onStartLogcat={(pid) => {
            if (!selectedSerial) return;
            window.adbApi.startLogcat(selectedSerial, pid ?? null);
          }}
          onStopLogcat={() => window.adbApi.stopLogcat()}
          onClearLogcatBuffer={() => setLogcatLines([])}
          onClearDeviceLogcat={async () => {
            if (!selectedSerial) return;
            const res = await window.adbApi.clearDeviceLogcat(selectedSerial);
            setLogcatLines([]);
            notifyCommandResult(res, 'Device logcat buffer cleared');
          }}
          onClearPidFilter={() => {
            setLogcatPidFilter(null);
            if (selectedSerial && logcatRunning) {
              setLogcatLines([]);
              window.adbApi.startLogcat(selectedSerial, null);
            }
          }}
        />

        {selectedDevice?.state === 'device' && (
          <AppInspector
            app={selectedApp}
            details={appDetails}
            loading={loadingAppDetails}
            busyAction={busyAppAction}
            onClose={() => {
              setSelectedApp(null);
              setAppDetails(null);
            }}
            onLaunch={() =>
              runAppAction(
                'launch',
                () =>
                  window.adbApi.launchApp(
                    selectedSerial!,
                    selectedApp!.packageName,
                    appDetails?.mainActivity
                  ),
                `Launched ${selectedApp!.packageName}`
              )
            }
            onForceStop={() =>
              runAppAction(
                'stop',
                () => window.adbApi.forceStopApp(selectedSerial!, selectedApp!.packageName),
                `Force-stopped ${selectedApp!.packageName}`
              )
            }
            onClearData={handleClearAppData}
            onUninstall={handleUninstallApp}
            onToggleEnabled={(enabled) =>
              runAppAction(
                'enable',
                () => window.adbApi.setAppEnabled(selectedSerial!, selectedApp!.packageName, enabled),
                `${enabled ? 'Enabled' : 'Disabled'} ${selectedApp!.packageName}`,
                true
              )
            }
            onOpenSettings={() =>
              runAppAction(
                'settings',
                () => window.adbApi.openAppSettings(selectedSerial!, selectedApp!.packageName),
                'Opened App Info on device'
              )
            }
            onPullApk={() =>
              runAppAction(
                'pullApk',
                () =>
                  window.adbApi.pullAppApk(
                    selectedSerial!,
                    selectedApp!.packageName,
                    selectedApp!.apkPath
                  ),
                `Extracted APK for ${selectedApp!.packageName}`
              )
            }
            onViewAppLogcat={handleViewAppLogcat}
            onGrantPermission={(perm) =>
              runAppAction(
                `grant:${perm}`,
                () => window.adbApi.grantPermission(selectedSerial!, selectedApp!.packageName, perm),
                `Granted ${perm}`
              )
            }
            onRevokePermission={(perm) =>
              runAppAction(
                `revoke:${perm}`,
                () => window.adbApi.revokePermission(selectedSerial!, selectedApp!.packageName, perm),
                `Revoked ${perm}`
              )
            }
          />
        )}
      </div>

      <CommandConsole
        open={consoleOpen}
        logs={commandLogs}
        selectedSerial={selectedSerial}
        onClose={() => setConsoleOpen(false)}
        onClearLogs={async () => {
          await window.adbApi.clearCommandLogs();
          setCommandLogs([]);
        }}
        onRunRawAdb={async (args, useSelected) => {
          const res = await window.adbApi.runRawAdbCommand(args, useSelected ? selectedSerial ?? undefined : undefined);
          await refreshDevices();
          return res;
        }}
      />

      {/* Modals */}
      <WirelessModal
        open={wirelessOpen}
        onClose={() => setWirelessOpen(false)}
        onConnect={async (addr) => {
          const res = await window.adbApi.connectWireless(addr);
          await refreshDevices();
          return res;
        }}
        onPair={(addr, code) => window.adbApi.pairWireless(addr, code)}
        onDisconnectAll={async () => {
          const res = await window.adbApi.disconnectWireless();
          await refreshDevices();
          return res;
        }}
      />

      <AdbSettingsModal
        open={settingsOpen}
        status={binaryStatus}
        onClose={() => setSettingsOpen(false)}
        onSetCustomPath={async (path) => {
          const updated = await window.adbApi.setCustomBinaryPath(path);
          setBinaryStatus(updated);
          if (updated.available) {
            pushToast(true, `Using ADB: ${updated.path}`);
            await refreshDevices();
          }
        }}
        onPickBinary={() => window.adbApi.pickBinaryFile()}
      />

      <ConfirmModal
        open={!!confirmState}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        extraCheckboxLabel={confirmState?.extraCheckboxLabel}
        onCancel={() => setConfirmState(null)}
        onConfirm={async (extra) => {
          const action = confirmState?.onConfirm;
          setConfirmState(null);
          if (action) await action(extra);
        }}
      />

      {/* Toasts */}
      <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex max-w-sm items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs shadow-lg backdrop-blur-md ${
              t.ok
                ? 'border-emerald-200 bg-white/95 text-emerald-900'
                : 'border-rose-200 bg-white/95 text-rose-900'
            }`}
          >
            {t.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
            )}
            <span className="line-clamp-2">{t.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
