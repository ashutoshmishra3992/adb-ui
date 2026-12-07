import type {
  AdbDevice,
  AdbDeviceState,
  AppDetails,
  AppPermission,
  InstalledApp,
  LogcatEntry,
  LogcatLevel,
} from '../../shared/types';

const KNOWN_STATES = new Set<AdbDeviceState>([
  'device',
  'offline',
  'unauthorized',
  'authorizing',
  'recovery',
  'sideload',
  'bootloader',
]);

export function inferConnectionType(serial: string): 'usb' | 'wifi' | 'emulator' {
  if (serial.startsWith('emulator-')) {
    return 'emulator';
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(serial) || serial.includes('_adb-tls-connect._tcp')) {
    return 'wifi';
  }
  return 'usb';
}

export function parseAdbDevices(output: string): AdbDevice[] {
  const devices: AdbDevice[] = [];
  const lines = output.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('List of devices') || line.startsWith('*')) {
      continue;
    }

    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;

    const serial = parts[0];
    const rawState = parts[1] as AdbDeviceState;
    const state: AdbDeviceState = KNOWN_STATES.has(rawState) ? rawState : 'unknown';

    let product: string | undefined;
    let model: string | undefined;
    let device: string | undefined;
    let transportId: string | undefined;

    for (const token of parts.slice(2)) {
      const idx = token.indexOf(':');
      if (idx === -1) continue;
      const key = token.slice(0, idx);
      const value = token.slice(idx + 1);
      if (key === 'product') product = value;
      else if (key === 'model') model = value.replace(/_/g, ' ');
      else if (key === 'device') device = value;
      else if (key === 'transport_id') transportId = value;
    }

    devices.push({
      serial,
      state,
      product,
      model,
      device,
      transportId,
      connectionType: inferConnectionType(serial),
    });
  }

  return devices;
}

export function parseGetProp(output: string): Record<string, string> {
  const props: Record<string, string> = {};
  const lines = output.split(/\r?\n/);
  const regex = /^\[([^\]]+)\]:\s*\[(.*)\]$/;

  for (const line of lines) {
    const match = line.trim().match(regex);
    if (match) {
      props[match[1]] = match[2];
    }
  }
  return props;
}

const BATTERY_STATUS_MAP: Record<string, string> = {
  '1': 'Unknown',
  '2': 'Charging',
  '3': 'Discharging',
  '4': 'Not charging',
  '5': 'Full',
};

export function parseDumpsysBattery(output: string): {
  level: number | null;
  status: string | null;
  temperature: number | null;
} {
  let level: number | null = null;
  let scale = 100;
  let status: string | null = null;
  let temperature: number | null = null;

  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('level:')) {
      const parsed = Number.parseInt(line.slice(6).trim(), 10);
      if (!Number.isNaN(parsed)) level = parsed;
    } else if (line.startsWith('scale:')) {
      const parsed = Number.parseInt(line.slice(6).trim(), 10);
      if (!Number.isNaN(parsed) && parsed > 0) scale = parsed;
    } else if (line.startsWith('status:')) {
      const code = line.slice(7).trim();
      status = BATTERY_STATUS_MAP[code] || code;
    } else if (line.startsWith('temperature:')) {
      const rawTemp = Number.parseInt(line.slice(12).trim(), 10);
      if (!Number.isNaN(rawTemp)) {
        temperature = Math.round(rawTemp) / 10;
      }
    }
  }

  if (level !== null && scale !== 100) {
    level = Math.round((level / scale) * 100);
  }

  return { level, status, temperature };
}

export function parseIpAddress(output: string): string | null {
  // Matches `ip route` ("src 192.168.1.42") or `ip addr` ("inet 192.168.1.42/24")
  const srcMatch = output.match(/\bsrc\s+(\d{1,3}(?:\.\d{1,3}){3})\b/);
  if (srcMatch) return srcMatch[1];

  const inetMatch = output.match(/\binet\s+(\d{1,3}(?:\.\d{1,3}){3})\/\d+/);
  if (inetMatch && inetMatch[1] !== '127.0.0.1') return inetMatch[1];

  return null;
}

export function parseWmSize(output: string): string | null {
  const overrideMatch = output.match(/Override size:\s*(\d+x\d+)/i);
  if (overrideMatch) return overrideMatch[1];
  const physicalMatch = output.match(/Physical size:\s*(\d+x\d+)/i);
  if (physicalMatch) return physicalMatch[1];
  return null;
}

export function parseWmDensity(output: string): string | null {
  const overrideMatch = output.match(/Override density:\s*(\d+)/i);
  if (overrideMatch) return `${overrideMatch[1]} dpi`;
  const physicalMatch = output.match(/Physical density:\s*(\d+)/i);
  if (physicalMatch) return `${physicalMatch[1]} dpi`;
  return null;
}

function parsePackageNamesSet(output: string): Set<string> {
  const set = new Set<string>();
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('package:')) continue;
    const rest = line.slice('package:'.length);
    const eqIndex = rest.lastIndexOf('=');
    const pkg = eqIndex !== -1 ? rest.slice(eqIndex + 1).trim() : rest.trim();
    if (pkg) set.add(pkg);
  }
  return set;
}

export function parsePackageList(
  allWithPathsOutput: string,
  systemPackagesOutput: string,
  disabledPackagesOutput: string
): InstalledApp[] {
  const systemSet = parsePackageNamesSet(systemPackagesOutput);
  const disabledSet = parsePackageNamesSet(disabledPackagesOutput);
  const appsMap = new Map<string, InstalledApp>();

  for (const rawLine of allWithPathsOutput.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('package:')) continue;
    const rest = line.slice('package:'.length);
    const eqIndex = rest.lastIndexOf('=');
    if (eqIndex === -1) continue;

    const apkPath = rest.slice(0, eqIndex).trim();
    const packageName = rest.slice(eqIndex + 1).trim();
    if (!packageName) continue;

    const isSystem =
      systemSet.has(packageName) ||
      apkPath.startsWith('/system/') ||
      apkPath.startsWith('/vendor/') ||
      apkPath.startsWith('/product/') ||
      apkPath.startsWith('/apex/');

    appsMap.set(packageName, {
      packageName,
      apkPath,
      isSystem,
      isDisabled: disabledSet.has(packageName),
    });
  }

  return Array.from(appsMap.values()).sort((a, b) => a.packageName.localeCompare(b.packageName));
}

export function parseDumpsysPackage(packageName: string, output: string): AppDetails {
  const versionNameMatch = output.match(/versionName=([^\s\r\n]+)/);
  const versionCodeMatch = output.match(/versionCode=(\d+)/);
  const minSdkMatch = output.match(/minSdk=(\d+)/);
  const targetSdkMatch = output.match(/targetSdk=(\d+)/);
  const uidMatch = output.match(/\buserId=(\d+)/);
  const installerMatch = output.match(/installerPackageName=([^\s\r\n]+)/);
  const firstInstallMatch = output.match(/firstInstallTime=([^\r\n]+)/);
  const lastUpdateMatch = output.match(/lastUpdateTime=([^\r\n]+)/);
  const codePathMatch = output.match(/codePath=([^\s\r\n]+)/);
  const dataDirMatch = output.match(/dataDir=([^\s\r\n]+)/);
  const enabledMatch = output.match(/enabled=(\d+)/);

  // Enabled in PackageManager: 0 = DEFAULT (enabled), 1 = ENABLED, 2/3/4 = DISABLED*
  const enabledCode = enabledMatch ? Number.parseInt(enabledMatch[1], 10) : 0;
  const enabled = enabledCode === 0 || enabledCode === 1;

  // Parse permissions sections
  const permMap = new Map<string, AppPermission>();
  let section: 'none' | 'requested' | 'install' | 'runtime' = 'none';

  for (const rawLine of output.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('requested permissions:')) {
      section = 'requested';
      continue;
    }
    if (trimmed.startsWith('install permissions:')) {
      section = 'install';
      continue;
    }
    if (trimmed.startsWith('runtime permissions:')) {
      section = 'runtime';
      continue;
    }
    if (
      section !== 'none' &&
      (trimmed === '' ||
        (!trimmed.includes('.') && !trimmed.startsWith('android.')) ||
        /^[A-Za-z ]+:$/.test(trimmed) ||
        trimmed.startsWith('User ') ||
        trimmed.startsWith('Queries:'))
    ) {
      if (trimmed.startsWith('User ') || trimmed.startsWith('Queries:') || /^[A-Za-z][A-Za-z0-9 _-]+:$/.test(trimmed)) {
        section = 'none';
      }
      continue;
    }

    if (section === 'requested') {
      const permName = trimmed.split(':')[0].trim();
      if (permName && !permMap.has(permName)) {
        permMap.set(permName, { name: permName, granted: false, runtime: false });
      }
    } else if (section === 'install' || section === 'runtime') {
      const match = trimmed.match(/^([^:\s]+):\s*granted=(true|false)/);
      if (match) {
        const permName = match[1];
        const granted = match[2] === 'true';
        permMap.set(permName, {
          name: permName,
          granted,
          runtime: section === 'runtime',
        });
      }
    }
  }

  const permissions = Array.from(permMap.values()).sort((a, b) => {
    if (a.runtime !== b.runtime) return a.runtime ? -1 : 1;
    if (a.granted !== b.granted) return a.granted ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return {
    packageName,
    versionName: versionNameMatch ? versionNameMatch[1] : null,
    versionCode: versionCodeMatch ? versionCodeMatch[1] : null,
    targetSdk: targetSdkMatch ? targetSdkMatch[1] : null,
    minSdk: minSdkMatch ? minSdkMatch[1] : null,
    uid: uidMatch ? uidMatch[1] : null,
    installerPackage: installerMatch && installerMatch[1] !== 'null' ? installerMatch[1] : null,
    firstInstallTime: firstInstallMatch ? firstInstallMatch[1].trim() : null,
    lastUpdateTime: lastUpdateMatch ? lastUpdateMatch[1].trim() : null,
    apkPath: codePathMatch ? codePathMatch[1] : null,
    dataDir: dataDirMatch ? dataDirMatch[1] : null,
    enabled,
    mainActivity: null,
    permissions,
  };
}

const VALID_LOGCAT_LEVELS = new Set<LogcatLevel>(['V', 'D', 'I', 'W', 'E', 'F', 'S']);

export function parseLogcatLine(rawLine: string, id: number): LogcatEntry {
  // threadtime format: `12-07 15:00:01.123  1234  5678 I TagName : Message`
  const threadtimeMatch = rawLine.match(
    /^(\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d{3})\s+(\d+)\s+(\d+)\s+([VDIWEFS])\s+([^:]*):\s?(.*)$/
  );
  if (threadtimeMatch) {
    const level = VALID_LOGCAT_LEVELS.has(threadtimeMatch[4] as LogcatLevel)
      ? (threadtimeMatch[4] as LogcatLevel)
      : '?';
    return {
      id,
      raw: rawLine,
      timestamp: threadtimeMatch[1],
      pid: threadtimeMatch[2],
      tid: threadtimeMatch[3],
      level,
      tag: threadtimeMatch[5].trim() || 'System',
      message: threadtimeMatch[6],
    };
  }

  return {
    id,
    raw: rawLine,
    timestamp: '',
    pid: '',
    tid: '',
    level: '?',
    tag: '',
    message: rawLine,
  };
}
