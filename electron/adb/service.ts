import type {
  AdbDevice,
  AppDetails,
  CommandResult,
  DeviceDetails,
  DeviceKeyEvent,
  InstalledApp,
  RebootTarget,
  ScreenshotResult,
} from '../../shared/types';
import {
  parseAdbDevices,
  parseDumpsysBattery,
  parseDumpsysPackage,
  parseGetProp,
  parseIpAddress,
  parsePackageList,
  parseWmDensity,
  parseWmSize,
} from './parsers';
import type { AdbRunner } from './runner';

/**
 * Escapes text for `adb shell input text <escaped>`.
 * Note that `adb shell` concatenates arguments and evaluates them via `/system/bin/sh` on the device.
 */
export function escapeAdbInputText(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/ /g, '%s')
    .replace(/([()<>|;&*?$~"'`!#])/g, '\\$1');
}

export class AdbService {
  constructor(private runner: AdbRunner) {}

  async startServer(): Promise<CommandResult> {
    return this.runner.run(['start-server']);
  }

  async killServer(): Promise<CommandResult> {
    return this.runner.run(['kill-server']);
  }

  async restartServer(): Promise<CommandResult> {
    const killRes = await this.runner.run(['kill-server']);
    const startRes = await this.runner.run(['start-server']);
    return {
      ...startRes,
      stdout: [killRes.stdout, startRes.stdout].filter(Boolean).join('\n'),
      stderr: [killRes.stderr, startRes.stderr].filter(Boolean).join('\n'),
      durationMs: killRes.durationMs + startRes.durationMs,
    };
  }

  async listDevices(): Promise<{ devices: AdbDevice[]; error?: string }> {
    const res = await this.runner.run(['devices', '-l'], {
      recordInHistory: false,
      timeoutMs: 10_000,
    });
    if (!res.success) {
      return { devices: [], error: res.stderr || 'Failed to query connected devices.' };
    }
    return { devices: parseAdbDevices(res.stdout) };
  }

  async connectWireless(address: string): Promise<CommandResult> {
    return this.runner.run(['connect', address.trim()], { timeoutMs: 15_000 });
  }

  async pairWireless(address: string, pairingCode: string): Promise<CommandResult> {
    return this.runner.run(['pair', address.trim(), pairingCode.trim()], { timeoutMs: 15_000 });
  }

  async disconnectWireless(address?: string): Promise<CommandResult> {
    const args = address?.trim() ? ['disconnect', address.trim()] : ['disconnect'];
    return this.runner.run(args);
  }

  async getDeviceDetails(serial: string): Promise<DeviceDetails> {
    const opts = { serial, recordInHistory: false, timeoutMs: 10_000 };
    const [propsRes, batteryRes, routeRes, wlanRes, sizeRes, densityRes] = await Promise.all([
      this.runner.run(['shell', 'getprop'], opts),
      this.runner.run(['shell', 'dumpsys', 'battery'], opts),
      this.runner.run(['shell', 'ip', 'route'], opts),
      this.runner.run(['shell', 'ip', '-f', 'inet', 'addr', 'show', 'wlan0'], opts),
      this.runner.run(['shell', 'wm', 'size'], opts),
      this.runner.run(['shell', 'wm', 'density'], opts),
    ]);

    const props = parseGetProp(propsRes.stdout);
    const battery = parseDumpsysBattery(batteryRes.stdout);
    const ipAddress = parseIpAddress(routeRes.stdout) || parseIpAddress(wlanRes.stdout);

    return {
      serial,
      model: props['ro.product.model'] || props['ro.product.vendor.model'] || 'Unknown Model',
      manufacturer: props['ro.product.manufacturer'] || props['ro.product.vendor.manufacturer'] || 'Unknown',
      brand: props['ro.product.brand'] || '',
      androidVersion: props['ro.build.version.release'] || 'Unknown',
      sdkVersion: props['ro.build.version.sdk'] || '?',
      abi: props['ro.product.cpu.abi'] || 'Unknown',
      buildId: props['ro.build.display.id'] || props['ro.build.id'] || '',
      securityPatch: props['ro.build.version.security_patch'] || '',
      batteryLevel: battery.level,
      batteryStatus: battery.status,
      batteryTemperature: battery.temperature,
      ipAddress,
      screenResolution: parseWmSize(sizeRes.stdout),
      screenDensity: parseWmDensity(densityRes.stdout),
    };
  }

  async rebootDevice(serial: string, target: RebootTarget): Promise<CommandResult> {
    const args = target === 'system' ? ['reboot'] : ['reboot', target];
    return this.runner.run(args, { serial });
  }

  async enableTcpIp(serial: string, port = 5555): Promise<CommandResult> {
    return this.runner.run(['tcpip', String(port)], { serial });
  }

  async installApk(
    serial: string,
    apkPath: string,
    options: { replace?: boolean; downgrade?: boolean; grantPermissions?: boolean } = {}
  ): Promise<CommandResult> {
    const args = ['install'];
    if (options.replace !== false) args.push('-r');
    if (options.downgrade) args.push('-d');
    if (options.grantPermissions) args.push('-g');
    args.push(apkPath);

    return this.runner.run(args, { serial, timeoutMs: 120_000 });
  }

  async takeScreenshot(serial: string): Promise<ScreenshotResult> {
    const res = await this.runner.runBinary(['exec-out', 'screencap', '-p'], {
      serial,
      timeoutMs: 15_000,
    });
    if (!res.success || !res.buffer || res.buffer.length === 0) {
      return {
        success: false,
        error: res.error || 'Failed to capture device screenshot.',
        durationMs: res.durationMs,
      };
    }
    const base64 = res.buffer.toString('base64');
    return {
      success: true,
      dataUrl: `data:image/png;base64,${base64}`,
      durationMs: res.durationMs,
    };
  }

  async sendKeyEvent(serial: string, keyCode: DeviceKeyEvent): Promise<CommandResult> {
    return this.runner.run(['shell', 'input', 'keyevent', keyCode], { serial });
  }

  async sendText(serial: string, text: string): Promise<CommandResult> {
    const escaped = escapeAdbInputText(text);
    return this.runner.run(['shell', 'input', 'text', escaped], { serial });
  }

  async openDeepLink(serial: string, url: string): Promise<CommandResult> {
    return this.runner.run(
      ['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', url.trim()],
      { serial }
    );
  }

  async setStayAwake(serial: string, enabled: boolean): Promise<CommandResult> {
    return this.runner.run(['shell', 'svc', 'power', 'stayon', enabled ? 'true' : 'false'], { serial });
  }

  async pushFile(serial: string, localPath: string, remoteDir: string): Promise<CommandResult> {
    return this.runner.run(['push', localPath, remoteDir], { serial, timeoutMs: 120_000 });
  }

  async pullFile(serial: string, remotePath: string, localPath: string): Promise<CommandResult> {
    return this.runner.run(['pull', remotePath, localPath], { serial, timeoutMs: 120_000 });
  }

  async runShellCommand(serial: string, shellCommand: string): Promise<CommandResult> {
    return this.runner.run(['shell', shellCommand], { serial, timeoutMs: 30_000 });
  }

  async runRawAdbCommand(args: string[], serial?: string): Promise<CommandResult> {
    return this.runner.run(args, { serial, timeoutMs: 30_000 });
  }

  async listApps(serial: string): Promise<InstalledApp[]> {
    const opts = { serial, recordInHistory: false, timeoutMs: 15_000 };
    const [allRes, sysRes, disabledRes] = await Promise.all([
      this.runner.run(['shell', 'pm', 'list', 'packages', '-f'], opts),
      this.runner.run(['shell', 'pm', 'list', 'packages', '-s'], opts),
      this.runner.run(['shell', 'pm', 'list', 'packages', '-d'], opts),
    ]);

    return parsePackageList(allRes.stdout, sysRes.stdout, disabledRes.stdout);
  }

  async getAppDetails(serial: string, packageName: string): Promise<AppDetails> {
    const opts = { serial, recordInHistory: false, timeoutMs: 15_000 };
    const [dumpsysRes, resolveRes] = await Promise.all([
      this.runner.run(['shell', 'dumpsys', 'package', packageName], opts),
      this.runner.run(['shell', 'cmd', 'package', 'resolve-activity', '--brief', packageName], opts),
    ]);

    const details = parseDumpsysPackage(packageName, dumpsysRes.stdout);

    if (resolveRes.success && resolveRes.stdout) {
      const lines = resolveRes.stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const lastLine = lines[lines.length - 1];
      if (lastLine && lastLine.includes('/') && !lastLine.toLowerCase().includes('no activity found')) {
        details.mainActivity = lastLine;
      }
    }

    return details;
  }

  async launchApp(serial: string, packageName: string, mainActivity?: string | null): Promise<CommandResult> {
    if (mainActivity && mainActivity.includes('/')) {
      return this.runner.run(['shell', 'am', 'start', '-n', mainActivity], { serial });
    }
    return this.runner.run(
      ['shell', 'monkey', '-p', packageName, '-c', 'android.intent.category.LAUNCHER', '1'],
      { serial }
    );
  }

  async forceStopApp(serial: string, packageName: string): Promise<CommandResult> {
    return this.runner.run(['shell', 'am', 'force-stop', packageName], { serial });
  }

  async clearAppData(serial: string, packageName: string): Promise<CommandResult> {
    return this.runner.run(['shell', 'pm', 'clear', packageName], { serial });
  }

  async uninstallApp(serial: string, packageName: string, keepData = false): Promise<CommandResult> {
    const args = keepData ? ['uninstall', '-k', packageName] : ['uninstall', packageName];
    return this.runner.run(args, { serial, timeoutMs: 60_000 });
  }

  async setAppEnabled(serial: string, packageName: string, enabled: boolean): Promise<CommandResult> {
    const args = enabled
      ? ['shell', 'pm', 'enable', packageName]
      : ['shell', 'pm', 'disable-user', '--user', '0', packageName];
    return this.runner.run(args, { serial });
  }

  async openAppSettings(serial: string, packageName: string): Promise<CommandResult> {
    return this.runner.run(
      [
        'shell',
        'am',
        'start',
        '-a',
        'android.settings.APPLICATION_DETAILS_SETTINGS',
        '-d',
        `package:${packageName}`,
      ],
      { serial }
    );
  }

  async grantPermission(serial: string, packageName: string, permission: string): Promise<CommandResult> {
    return this.runner.run(['shell', 'pm', 'grant', packageName, permission], { serial });
  }

  async revokePermission(serial: string, packageName: string, permission: string): Promise<CommandResult> {
    return this.runner.run(['shell', 'pm', 'revoke', packageName, permission], { serial });
  }

  async getAppPid(serial: string, packageName: string): Promise<string | null> {
    const res = await this.runner.run(['shell', 'pidof', '-s', packageName], {
      serial,
      recordInHistory: false,
    });
    if (!res.success || !res.stdout) return null;
    const pid = res.stdout.trim().split(/\s+/)[0];
    return pid && /^\d+$/.test(pid) ? pid : null;
  }

  async clearDeviceLogcat(serial: string): Promise<CommandResult> {
    return this.runner.run(['logcat', '-c'], { serial });
  }
}
