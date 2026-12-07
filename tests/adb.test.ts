import { describe, expect, it } from 'vitest';
import { getAdbCandidates } from '../electron/adb/binary';
import {
  parseAdbDevices,
  parseDumpsysBattery,
  parseDumpsysPackage,
  parseGetProp,
  parseIpAddress,
  parseLogcatLine,
  parsePackageList,
  parseWmDensity,
  parseWmSize,
} from '../electron/adb/parsers';
import { escapeAdbInputText } from '../electron/adb/service';

describe('parseAdbDevices', () => {
  it('parses USB, Wi-Fi, emulator, unauthorized, and offline devices across CRLF and LF', () => {
    const raw = [
      '* daemon not running; starting now at tcp:5037',
      '* daemon started successfully',
      'List of devices attached',
      'R5CR12345AB\tdevice product:o1s model:SM_G991B device:o1s transport_id:1',
      '192.168.1.42:5555\tdevice product:panther model:Pixel_7 device:panther transport_id:2',
      'emulator-5554\toffline transport_id:3',
      'ABCD9876\tunauthorized usb:1-2 transport_id:4',
      'adb-12345._adb-tls-connect._tcp\tdevice model:Pixel_8 transport_id:5',
      '',
    ].join('\r\n');

    const devices = parseAdbDevices(raw);
    expect(devices).toHaveLength(5);

    expect(devices[0]).toMatchObject({
      serial: 'R5CR12345AB',
      state: 'device',
      model: 'SM G991B',
      connectionType: 'usb',
      transportId: '1',
    });

    expect(devices[1]).toMatchObject({
      serial: '192.168.1.42:5555',
      state: 'device',
      model: 'Pixel 7',
      connectionType: 'wifi',
    });

    expect(devices[2]).toMatchObject({
      serial: 'emulator-5554',
      state: 'offline',
      connectionType: 'emulator',
    });

    expect(devices[3]).toMatchObject({
      serial: 'ABCD9876',
      state: 'unauthorized',
      connectionType: 'usb',
    });

    expect(devices[4]).toMatchObject({
      serial: 'adb-12345._adb-tls-connect._tcp',
      state: 'device',
      connectionType: 'wifi',
    });
  });
});

describe('device property & metrics parsers', () => {
  it('parses getprop output', () => {
    const props = parseGetProp('[ro.product.model]: [Pixel 8 Pro]\n[ro.build.version.sdk]: [35]\n');
    expect(props['ro.product.model']).toBe('Pixel 8 Pro');
    expect(props['ro.build.version.sdk']).toBe('35');
  });

  it('parses dumpsys battery output', () => {
    const battery = parseDumpsysBattery('  AC powered: false\n  USB powered: true\n  status: 2\n  level: 84\n  scale: 100\n  temperature: 315\n');
    expect(battery).toEqual({ level: 84, status: 'Charging', temperature: 31.5 });
  });

  it('parses IP address, screen size, and density', () => {
    expect(parseIpAddress('192.168.1.0/24 dev wlan0 proto kernel scope link src 192.168.1.88')).toBe('192.168.1.88');
    expect(parseWmSize('Physical size: 1080x2400\nOverride size: 720x1600')).toBe('720x1600');
    expect(parseWmDensity('Physical density: 420')).toBe('420 dpi');
  });
});

describe('package & dumpsys parsers', () => {
  it('parses installed packages with system and disabled flags even when APK path contains =', () => {
    const all = [
      'package:/data/app/~~abc==/com.example.app-xyz==/base.apk=com.example.app',
      'package:/system/priv-app/Settings/Settings.apk=com.android.settings',
      'package:/product/app/Maps/Maps.apk=com.google.android.apps.maps',
    ].join('\n');
    const system = 'package:com.android.settings\npackage:com.google.android.apps.maps\n';
    const disabled = 'package:com.google.android.apps.maps\n';

    const apps = parsePackageList(all, system, disabled);
    expect(apps).toHaveLength(3);

    const example = apps.find((a) => a.packageName === 'com.example.app');
    expect(example).toEqual({
      packageName: 'com.example.app',
      apkPath: '/data/app/~~abc==/com.example.app-xyz==/base.apk',
      isSystem: false,
      isDisabled: false,
    });

    const maps = apps.find((a) => a.packageName === 'com.google.android.apps.maps');
    expect(maps?.isSystem).toBe(true);
    expect(maps?.isDisabled).toBe(true);
  });

  it('parses dumpsys package details and permissions', () => {
    const dump = `
      Package [com.example.app] (12345):
        userId=10245
        codePath=/data/app/com.example.app
        dataDir=/data/user/0/com.example.app
        versionCode=42 minSdk=24 targetSdk=35
        versionName=2.4.1
        installerPackageName=com.android.vending
        firstInstallTime=2026-01-10 10:00:00
        lastUpdateTime=2026-02-12 12:30:00
        User 0: ceDataInode=10 installed=true hidden=false stopped=false enabled=0
        requested permissions:
          android.permission.INTERNET
          android.permission.CAMERA
        install permissions:
          android.permission.INTERNET: granted=true
        runtime permissions:
          android.permission.CAMERA: granted=false
    `;

    const details = parseDumpsysPackage('com.example.app', dump);
    expect(details.versionName).toBe('2.4.1');
    expect(details.versionCode).toBe('42');
    expect(details.minSdk).toBe('24');
    expect(details.targetSdk).toBe('35');
    expect(details.uid).toBe('10245');
    expect(details.enabled).toBe(true);
    expect(details.permissions).toEqual([
      { name: 'android.permission.CAMERA', granted: false, runtime: true },
      { name: 'android.permission.INTERNET', granted: true, runtime: false },
    ]);
  });
});

describe('logcat & shell helpers', () => {
  it('parses threadtime logcat lines', () => {
    const parsed = parseLogcatLine('12-07 15:01:02.345  1234  5678 E ActivityManager: Crash detected', 7);
    expect(parsed).toMatchObject({
      id: 7,
      timestamp: '12-07 15:01:02.345',
      pid: '1234',
      tid: '5678',
      level: 'E',
      tag: 'ActivityManager',
      message: 'Crash detected',
    });
  });

  it('escapes adb shell input text safely', () => {
    expect(escapeAdbInputText('hello world!')).toBe('hello%sworld\\!');
  });
});

describe('getAdbCandidates cross-platform', () => {
  it('includes Windows SDK and custom path candidates', () => {
    const candidates = getAdbCandidates(
      'win32',
      { LOCALAPPDATA: 'C:\\Users\\Dev\\AppData\\Local', PATH: 'C:\\Tools' },
      'C:\\Users\\Dev',
      'D:\\Custom\\adb.exe'
    );
    expect(candidates[0]).toBe('D:\\Custom\\adb.exe');
    expect(candidates).toContain('C:\\Users\\Dev\\AppData\\Local\\Android\\Sdk\\platform-tools\\adb.exe');
    expect(candidates).toContain('C:\\Tools\\adb.exe');
  });

  it('includes macOS GUI SDK and Homebrew candidates', () => {
    const candidates = getAdbCandidates(
      'darwin',
      { PATH: '/usr/bin:/bin' },
      '/Users/dev',
      null
    );
    expect(candidates).toContain('/Users/dev/Library/Android/sdk/platform-tools/adb');
    expect(candidates).toContain('/opt/homebrew/bin/adb');
    expect(candidates).toContain('/usr/local/bin/adb');
  });
});
