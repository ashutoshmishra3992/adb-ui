import { BrowserWindow, app, dialog, ipcMain } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { DeviceKeyEvent, RebootTarget } from '../shared/types';
import { resolveAdbBinary } from './adb/binary';
import { AdbRunner, LogcatManager } from './adb/runner';
import { AdbService } from './adb/service';
import { SettingsStore } from './settings';

let mainWindow: BrowserWindow | null = null;
let settingsStore: SettingsStore;
const runner = new AdbRunner();
const adbService = new AdbService(runner);

const logcatManager = new LogcatManager(
  () => runner.getAdbPath(),
  (batch) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('adb:logcatBatch', batch);
    }
  },
  (state) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('adb:logcatState', state);
    }
  }
);

runner.subscribeLogs((entry) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('adb:commandLog', entry);
  }
});

async function refreshBinaryResolution() {
  const settings = settingsStore.load();
  const status = await resolveAdbBinary(settings.customAdbPath);
  runner.setAdbPath(status.path);
  return status;
}

function createMainWindow() {
  const isMac = process.platform === 'darwin';

  mainWindow = new BrowserWindow({
    width: 1420,
    height: 900,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#f8fafc',
    title: 'ADB UI',
    autoHideMenuBar: !isMac,
    ...(isMac
      ? {
          titleBarStyle: 'hiddenInset' as const,
          trafficLightPosition: { x: 14, y: 14 },
        }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const isDev = !app.isPackaged && process.argv.includes('--dev');
  if (isDev) {
    const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    logcatManager.stop();
    mainWindow = null;
  });
}

function registerIpcHandlers() {
  ipcMain.handle('adb:getBinaryStatus', () => refreshBinaryResolution());

  ipcMain.handle('adb:setCustomBinaryPath', async (_event, customPath: string | null) => {
    const clean = customPath && customPath.trim() ? customPath.trim() : null;
    settingsStore.save({ customAdbPath: clean });
    return refreshBinaryResolution();
  });

  ipcMain.handle('adb:pickBinaryFile', async () => {
    const win = mainWindow ?? undefined;
    const isWin = process.platform === 'win32';
    const result = await dialog.showOpenDialog(win!, {
      title: 'Select ADB Executable',
      properties: ['openFile'],
      filters: isWin
        ? [{ name: 'ADB Executable', extensions: ['exe'] }, { name: 'All Files', extensions: ['*'] }]
        : [{ name: 'All Files', extensions: ['*'] }],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('adb:startServer', () => adbService.startServer());
  ipcMain.handle('adb:killServer', () => adbService.killServer());
  ipcMain.handle('adb:restartServer', () => adbService.restartServer());

  ipcMain.handle('adb:listDevices', async () => {
    if (!runner.getAdbPath()) {
      await refreshBinaryResolution();
    }
    return adbService.listDevices();
  });

  ipcMain.handle('adb:connectWireless', (_e, address: string) => adbService.connectWireless(address));
  ipcMain.handle('adb:pairWireless', (_e, address: string, code: string) =>
    adbService.pairWireless(address, code)
  );
  ipcMain.handle('adb:disconnectWireless', (_e, address?: string) => adbService.disconnectWireless(address));

  ipcMain.handle('adb:getDeviceDetails', (_e, serial: string) => adbService.getDeviceDetails(serial));
  ipcMain.handle('adb:rebootDevice', (_e, serial: string, target: RebootTarget) =>
    adbService.rebootDevice(serial, target)
  );
  ipcMain.handle('adb:enableTcpIp', (_e, serial: string, port?: number) => adbService.enableTcpIp(serial, port));

  ipcMain.handle('adb:pickApkFile', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Select APK File',
      properties: ['openFile'],
      filters: [{ name: 'Android Package (APK)', extensions: ['apk'] }],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle(
    'adb:installApk',
    async (
      _e,
      serial: string,
      apkPath?: string,
      options?: { replace?: boolean; downgrade?: boolean; grantPermissions?: boolean }
    ) => {
      let targetPath = apkPath;
      if (!targetPath) {
        const picked = await dialog.showOpenDialog(mainWindow!, {
          title: 'Select APK to Install',
          properties: ['openFile'],
          filters: [{ name: 'Android Package (APK)', extensions: ['apk'] }],
        });
        if (picked.canceled || picked.filePaths.length === 0) return null;
        targetPath = picked.filePaths[0];
      }
      return adbService.installApk(serial, targetPath, options);
    }
  );

  ipcMain.handle('adb:takeScreenshot', (_e, serial: string) => adbService.takeScreenshot(serial));

  ipcMain.handle('adb:saveScreenshot', async (_e, dataUrl: string, defaultName: string) => {
    const result = await dialog.showSaveDialog(mainWindow!, {
      title: 'Save Screenshot',
      defaultPath: defaultName,
      filters: [{ name: 'PNG Image', extensions: ['png'] }],
    });
    if (result.canceled || !result.filePath) return { saved: false };
    const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    fs.writeFileSync(result.filePath, Buffer.from(base64, 'base64'));
    return { saved: true, filePath: result.filePath };
  });

  ipcMain.handle('adb:sendKeyEvent', (_e, serial: string, keyCode: DeviceKeyEvent) =>
    adbService.sendKeyEvent(serial, keyCode)
  );
  ipcMain.handle('adb:sendText', (_e, serial: string, text: string) => adbService.sendText(serial, text));
  ipcMain.handle('adb:openDeepLink', (_e, serial: string, url: string) => adbService.openDeepLink(serial, url));
  ipcMain.handle('adb:setStayAwake', (_e, serial: string, enabled: boolean) =>
    adbService.setStayAwake(serial, enabled)
  );

  ipcMain.handle('adb:pushFile', async (_e, serial: string, remoteDir: string) => {
    const picked = await dialog.showOpenDialog(mainWindow!, {
      title: 'Select File to Push to Device',
      properties: ['openFile'],
    });
    if (picked.canceled || picked.filePaths.length === 0) return null;
    return adbService.pushFile(serial, picked.filePaths[0], remoteDir);
  });

  ipcMain.handle('adb:pullFile', async (_e, serial: string, remotePath: string) => {
    const baseName = path.posix.basename(remotePath) || 'pulled-file';
    const picked = await dialog.showSaveDialog(mainWindow!, {
      title: 'Save Pulled File As',
      defaultPath: baseName,
    });
    if (picked.canceled || !picked.filePath) return null;
    return adbService.pullFile(serial, remotePath, picked.filePath);
  });

  ipcMain.handle('adb:runShellCommand', (_e, serial: string, shellCommand: string) =>
    adbService.runShellCommand(serial, shellCommand)
  );
  ipcMain.handle('adb:runRawAdbCommand', (_e, args: string[], serial?: string) =>
    adbService.runRawAdbCommand(args, serial)
  );

  ipcMain.handle('adb:listApps', (_e, serial: string) => adbService.listApps(serial));
  ipcMain.handle('adb:getAppDetails', (_e, serial: string, packageName: string) =>
    adbService.getAppDetails(serial, packageName)
  );
  ipcMain.handle('adb:launchApp', (_e, serial: string, packageName: string, mainActivity?: string | null) =>
    adbService.launchApp(serial, packageName, mainActivity)
  );
  ipcMain.handle('adb:forceStopApp', (_e, serial: string, packageName: string) =>
    adbService.forceStopApp(serial, packageName)
  );
  ipcMain.handle('adb:clearAppData', (_e, serial: string, packageName: string) =>
    adbService.clearAppData(serial, packageName)
  );
  ipcMain.handle('adb:uninstallApp', (_e, serial: string, packageName: string, keepData?: boolean) =>
    adbService.uninstallApp(serial, packageName, keepData)
  );
  ipcMain.handle('adb:setAppEnabled', (_e, serial: string, packageName: string, enabled: boolean) =>
    adbService.setAppEnabled(serial, packageName, enabled)
  );
  ipcMain.handle('adb:openAppSettings', (_e, serial: string, packageName: string) =>
    adbService.openAppSettings(serial, packageName)
  );
  ipcMain.handle('adb:pullAppApk', async (_e, serial: string, packageName: string, apkPath: string) => {
    const picked = await dialog.showSaveDialog(mainWindow!, {
      title: `Extract APK for ${packageName}`,
      defaultPath: `${packageName}.apk`,
      filters: [{ name: 'Android Package (APK)', extensions: ['apk'] }],
    });
    if (picked.canceled || !picked.filePath) return null;
    return adbService.pullFile(serial, apkPath, picked.filePath);
  });
  ipcMain.handle('adb:grantPermission', (_e, serial: string, packageName: string, permission: string) =>
    adbService.grantPermission(serial, packageName, permission)
  );
  ipcMain.handle('adb:revokePermission', (_e, serial: string, packageName: string, permission: string) =>
    adbService.revokePermission(serial, packageName, permission)
  );
  ipcMain.handle('adb:getAppPid', (_e, serial: string, packageName: string) =>
    adbService.getAppPid(serial, packageName)
  );

  ipcMain.handle('adb:startLogcat', (_e, serial: string, pid?: string | null) =>
    logcatManager.start(serial, pid)
  );
  ipcMain.handle('adb:stopLogcat', () => {
    logcatManager.stop();
  });
  ipcMain.handle('adb:clearDeviceLogcat', (_e, serial: string) => adbService.clearDeviceLogcat(serial));

  ipcMain.handle('adb:getCommandLogs', () => runner.getLogs());
  ipcMain.handle('adb:clearCommandLogs', () => {
    runner.clearLogs();
  });
}

app.whenReady().then(async () => {
  settingsStore = new SettingsStore(app.getPath('userData'));
  await refreshBinaryResolution();
  registerIpcHandlers();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  logcatManager.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
