export type Platform = 'win32' | 'darwin' | 'linux' | string;

export interface AdbBinaryStatus {
  available: boolean;
  path: string | null;
  version: string | null;
  platform: Platform;
  customPath: string | null;
  candidatesChecked: string[];
  error?: string;
}

export type AdbDeviceState =
  | 'device'
  | 'offline'
  | 'unauthorized'
  | 'authorizing'
  | 'recovery'
  | 'sideload'
  | 'bootloader'
  | 'unknown';

export interface AdbDevice {
  serial: string;
  state: AdbDeviceState;
  product?: string;
  model?: string;
  device?: string;
  transportId?: string;
  connectionType: 'usb' | 'wifi' | 'emulator';
}

export interface DeviceDetails {
  serial: string;
  model: string;
  manufacturer: string;
  brand: string;
  androidVersion: string;
  sdkVersion: string;
  abi: string;
  buildId: string;
  securityPatch: string;
  batteryLevel: number | null;
  batteryStatus: string | null;
  batteryTemperature: number | null;
  ipAddress: string | null;
  screenResolution: string | null;
  screenDensity: string | null;
}

export interface InstalledApp {
  packageName: string;
  apkPath: string;
  isSystem: boolean;
  isDisabled: boolean;
}

export interface AppPermission {
  name: string;
  granted: boolean;
  runtime: boolean;
}

export interface AppDetails {
  packageName: string;
  versionName: string | null;
  versionCode: string | null;
  targetSdk: string | null;
  minSdk: string | null;
  uid: string | null;
  installerPackage: string | null;
  firstInstallTime: string | null;
  lastUpdateTime: string | null;
  apkPath: string | null;
  dataDir: string | null;
  enabled: boolean;
  mainActivity: string | null;
  permissions: AppPermission[];
}

export interface CommandResult {
  success: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
  command: string;
  durationMs: number;
}

export interface CommandLogEntry {
  id: string;
  timestamp: number;
  command: string;
  args: string[];
  serial?: string;
  exitCode: number;
  durationMs: number;
  stdout: string;
  stderr: string;
  success: boolean;
}

export type LogcatLevel = 'V' | 'D' | 'I' | 'W' | 'E' | 'F' | 'S' | '?';

export interface LogcatEntry {
  id: number;
  raw: string;
  timestamp: string;
  pid: string;
  tid: string;
  level: LogcatLevel;
  tag: string;
  message: string;
}

export type RebootTarget = 'system' | 'recovery' | 'bootloader' | 'fastboot';

export type DeviceKeyEvent =
  | 'KEYCODE_HOME'
  | 'KEYCODE_BACK'
  | 'KEYCODE_APP_SWITCH'
  | 'KEYCODE_POWER'
  | 'KEYCODE_WAKEUP'
  | 'KEYCODE_SLEEP'
  | 'KEYCODE_VOLUME_UP'
  | 'KEYCODE_VOLUME_DOWN'
  | 'KEYCODE_VOLUME_MUTE'
  | 'KEYCODE_ENTER'
  | 'KEYCODE_MENU';

export interface ScreenshotResult {
  success: boolean;
  dataUrl?: string;
  error?: string;
  durationMs: number;
}

export interface AdbApi {
  // Binary & Server
  getBinaryStatus: () => Promise<AdbBinaryStatus>;
  setCustomBinaryPath: (customPath: string | null) => Promise<AdbBinaryStatus>;
  pickBinaryFile: () => Promise<string | null>;
  startServer: () => Promise<CommandResult>;
  killServer: () => Promise<CommandResult>;
  restartServer: () => Promise<CommandResult>;

  // Global / Device Discovery & Wireless
  listDevices: () => Promise<{ devices: AdbDevice[]; error?: string }>;
  connectWireless: (address: string) => Promise<CommandResult>;
  pairWireless: (address: string, pairingCode: string) => Promise<CommandResult>;
  disconnectWireless: (address?: string) => Promise<CommandResult>;

  // Device-level operations
  getDeviceDetails: (serial: string) => Promise<DeviceDetails>;
  rebootDevice: (serial: string, target: RebootTarget) => Promise<CommandResult>;
  enableTcpIp: (serial: string, port?: number) => Promise<CommandResult>;
  installApk: (serial: string, apkPath?: string, options?: { replace?: boolean; downgrade?: boolean; grantPermissions?: boolean }) => Promise<CommandResult | null>;
  pickApkFile: () => Promise<string | null>;
  takeScreenshot: (serial: string) => Promise<ScreenshotResult>;
  saveScreenshot: (dataUrl: string, defaultName: string) => Promise<{ saved: boolean; filePath?: string }>;
  sendKeyEvent: (serial: string, keyCode: DeviceKeyEvent) => Promise<CommandResult>;
  sendText: (serial: string, text: string) => Promise<CommandResult>;
  openDeepLink: (serial: string, url: string) => Promise<CommandResult>;
  setStayAwake: (serial: string, enabled: boolean) => Promise<CommandResult>;
  pushFile: (serial: string, remoteDir: string) => Promise<CommandResult | null>;
  pullFile: (serial: string, remotePath: string) => Promise<CommandResult | null>;
  runShellCommand: (serial: string, shellCommand: string) => Promise<CommandResult>;
  runRawAdbCommand: (args: string[], serial?: string) => Promise<CommandResult>;

  // App-level operations
  listApps: (serial: string) => Promise<InstalledApp[]>;
  getAppDetails: (serial: string, packageName: string) => Promise<AppDetails>;
  launchApp: (serial: string, packageName: string, mainActivity?: string | null) => Promise<CommandResult>;
  forceStopApp: (serial: string, packageName: string) => Promise<CommandResult>;
  clearAppData: (serial: string, packageName: string) => Promise<CommandResult>;
  uninstallApp: (serial: string, packageName: string, keepData?: boolean) => Promise<CommandResult>;
  setAppEnabled: (serial: string, packageName: string, enabled: boolean) => Promise<CommandResult>;
  openAppSettings: (serial: string, packageName: string) => Promise<CommandResult>;
  pullAppApk: (serial: string, packageName: string, apkPath: string) => Promise<CommandResult | null>;
  grantPermission: (serial: string, packageName: string, permission: string) => Promise<CommandResult>;
  revokePermission: (serial: string, packageName: string, permission: string) => Promise<CommandResult>;
  getAppPid: (serial: string, packageName: string) => Promise<string | null>;

  // Logcat streaming
  startLogcat: (serial: string, pid?: string | null) => Promise<{ started: boolean; error?: string }>;
  stopLogcat: () => Promise<void>;
  clearDeviceLogcat: (serial: string) => Promise<CommandResult>;
  onLogcatBatch: (callback: (lines: LogcatEntry[]) => void) => () => void;
  onLogcatState: (callback: (state: { running: boolean; serial: string | null; error?: string }) => void) => () => void;

  // Command History
  getCommandLogs: () => Promise<CommandLogEntry[]>;
  clearCommandLogs: () => Promise<void>;
  onCommandLog: (callback: (entry: CommandLogEntry) => void) => () => void;

  // App Info
  getPlatform: () => Platform;
}
