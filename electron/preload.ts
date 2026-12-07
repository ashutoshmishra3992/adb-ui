import { contextBridge, ipcRenderer } from 'electron';
import type { AdbApi, CommandLogEntry, LogcatEntry } from '../shared/types';

const api: AdbApi = {
  getBinaryStatus: () => ipcRenderer.invoke('adb:getBinaryStatus'),
  setCustomBinaryPath: (customPath) => ipcRenderer.invoke('adb:setCustomBinaryPath', customPath),
  pickBinaryFile: () => ipcRenderer.invoke('adb:pickBinaryFile'),
  startServer: () => ipcRenderer.invoke('adb:startServer'),
  killServer: () => ipcRenderer.invoke('adb:killServer'),
  restartServer: () => ipcRenderer.invoke('adb:restartServer'),

  listDevices: () => ipcRenderer.invoke('adb:listDevices'),
  connectWireless: (address) => ipcRenderer.invoke('adb:connectWireless', address),
  pairWireless: (address, pairingCode) => ipcRenderer.invoke('adb:pairWireless', address, pairingCode),
  disconnectWireless: (address) => ipcRenderer.invoke('adb:disconnectWireless', address),

  getDeviceDetails: (serial) => ipcRenderer.invoke('adb:getDeviceDetails', serial),
  rebootDevice: (serial, target) => ipcRenderer.invoke('adb:rebootDevice', serial, target),
  enableTcpIp: (serial, port) => ipcRenderer.invoke('adb:enableTcpIp', serial, port),
  installApk: (serial, apkPath, options) => ipcRenderer.invoke('adb:installApk', serial, apkPath, options),
  pickApkFile: () => ipcRenderer.invoke('adb:pickApkFile'),
  takeScreenshot: (serial) => ipcRenderer.invoke('adb:takeScreenshot', serial),
  saveScreenshot: (dataUrl, defaultName) => ipcRenderer.invoke('adb:saveScreenshot', dataUrl, defaultName),
  sendKeyEvent: (serial, keyCode) => ipcRenderer.invoke('adb:sendKeyEvent', serial, keyCode),
  sendText: (serial, text) => ipcRenderer.invoke('adb:sendText', serial, text),
  openDeepLink: (serial, url) => ipcRenderer.invoke('adb:openDeepLink', serial, url),
  setStayAwake: (serial, enabled) => ipcRenderer.invoke('adb:setStayAwake', serial, enabled),
  pushFile: (serial, remoteDir) => ipcRenderer.invoke('adb:pushFile', serial, remoteDir),
  pullFile: (serial, remotePath) => ipcRenderer.invoke('adb:pullFile', serial, remotePath),
  runShellCommand: (serial, shellCommand) => ipcRenderer.invoke('adb:runShellCommand', serial, shellCommand),
  runRawAdbCommand: (args, serial) => ipcRenderer.invoke('adb:runRawAdbCommand', args, serial),

  listApps: (serial) => ipcRenderer.invoke('adb:listApps', serial),
  getAppDetails: (serial, packageName) => ipcRenderer.invoke('adb:getAppDetails', serial, packageName),
  launchApp: (serial, packageName, mainActivity) =>
    ipcRenderer.invoke('adb:launchApp', serial, packageName, mainActivity),
  forceStopApp: (serial, packageName) => ipcRenderer.invoke('adb:forceStopApp', serial, packageName),
  clearAppData: (serial, packageName) => ipcRenderer.invoke('adb:clearAppData', serial, packageName),
  uninstallApp: (serial, packageName, keepData) =>
    ipcRenderer.invoke('adb:uninstallApp', serial, packageName, keepData),
  setAppEnabled: (serial, packageName, enabled) =>
    ipcRenderer.invoke('adb:setAppEnabled', serial, packageName, enabled),
  openAppSettings: (serial, packageName) => ipcRenderer.invoke('adb:openAppSettings', serial, packageName),
  pullAppApk: (serial, packageName, apkPath) => ipcRenderer.invoke('adb:pullAppApk', serial, packageName, apkPath),
  grantPermission: (serial, packageName, permission) =>
    ipcRenderer.invoke('adb:grantPermission', serial, packageName, permission),
  revokePermission: (serial, packageName, permission) =>
    ipcRenderer.invoke('adb:revokePermission', serial, packageName, permission),
  getAppPid: (serial, packageName) => ipcRenderer.invoke('adb:getAppPid', serial, packageName),

  startLogcat: (serial, pid) => ipcRenderer.invoke('adb:startLogcat', serial, pid),
  stopLogcat: () => ipcRenderer.invoke('adb:stopLogcat'),
  clearDeviceLogcat: (serial) => ipcRenderer.invoke('adb:clearDeviceLogcat', serial),

  onLogcatBatch: (callback) => {
    const handler = (_event: Electron.IpcRendererEvent, lines: LogcatEntry[]) => callback(lines);
    ipcRenderer.on('adb:logcatBatch', handler);
    return () => ipcRenderer.removeListener('adb:logcatBatch', handler);
  },

  onLogcatState: (callback) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      state: { running: boolean; serial: string | null; error?: string }
    ) => callback(state);
    ipcRenderer.on('adb:logcatState', handler);
    return () => ipcRenderer.removeListener('adb:logcatState', handler);
  },

  getCommandLogs: () => ipcRenderer.invoke('adb:getCommandLogs'),
  clearCommandLogs: () => ipcRenderer.invoke('adb:clearCommandLogs'),

  onCommandLog: (callback) => {
    const handler = (_event: Electron.IpcRendererEvent, entry: CommandLogEntry) => callback(entry);
    ipcRenderer.on('adb:commandLog', handler);
    return () => ipcRenderer.removeListener('adb:commandLog', handler);
  },

  getPlatform: () => process.platform,
};

contextBridge.exposeInMainWorld('adbApi', api);
