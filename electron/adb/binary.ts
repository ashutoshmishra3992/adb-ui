import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { promisify } from 'node:util';
import type { AdbBinaryStatus, Platform } from '../../shared/types';

const execFileAsync = promisify(execFile);

/**
 * Generates ordered candidate paths for the `adb` binary across Windows, macOS, and Linux.
 * GUI apps on macOS often launch without shell PATH, so standard Homebrew and Android SDK
 * directories are checked explicitly.
 */
export function getAdbCandidates(
  platform: Platform,
  env: NodeJS.ProcessEnv,
  homeDir: string,
  customPath?: string | null
): string[] {
  const candidates: string[] = [];
  const add = (candidate: string | undefined | null) => {
    if (!candidate) return;
    const trimmed = candidate.trim();
    if (trimmed && !candidates.includes(trimmed)) {
      candidates.push(trimmed);
    }
  };

  if (customPath) {
    add(customPath);
  }

  const exeName = platform === 'win32' ? 'adb.exe' : 'adb';
  const pathHelpers = platform === 'win32' ? path.win32 : path.posix;

  // Check ANDROID_HOME / ANDROID_SDK_ROOT
  add(env.ANDROID_HOME ? pathHelpers.join(env.ANDROID_HOME, 'platform-tools', exeName) : null);
  add(env.ANDROID_SDK_ROOT ? pathHelpers.join(env.ANDROID_SDK_ROOT, 'platform-tools', exeName) : null);

  // Check PATH entries directly without invoking a shell
  const pathEnv = env.PATH || env.Path || '';
  const delimiter = platform === 'win32' ? ';' : ':';
  for (const dir of pathEnv.split(delimiter)) {
    const cleanDir = dir.trim().replace(/^"|"$/g, '');
    if (cleanDir) {
      add(pathHelpers.join(cleanDir, exeName));
    }
  }

  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA || (homeDir ? path.win32.join(homeDir, 'AppData', 'Local') : '');
    if (localAppData) {
      add(path.win32.join(localAppData, 'Android', 'Sdk', 'platform-tools', 'adb.exe'));
    }
    if (homeDir) {
      add(path.win32.join(homeDir, 'AppData', 'Local', 'Android', 'Sdk', 'platform-tools', 'adb.exe'));
    }
    add('C:\\Android\\platform-tools\\adb.exe');
    add('C:\\platform-tools\\adb.exe');
  } else if (platform === 'darwin') {
    if (homeDir) {
      add(path.posix.join(homeDir, 'Library', 'Android', 'sdk', 'platform-tools', 'adb'));
      add(path.posix.join(homeDir, 'Android', 'Sdk', 'platform-tools', 'adb'));
    }
    add('/opt/homebrew/bin/adb');
    add('/usr/local/bin/adb');
    add('/opt/homebrew/share/android-commandlinetools/platform-tools/adb');
    add('/usr/local/share/android-commandlinetools/platform-tools/adb');
  } else {
    if (homeDir) {
      add(path.posix.join(homeDir, 'Android', 'Sdk', 'platform-tools', 'adb'));
    }
    add('/usr/bin/adb');
    add('/usr/local/bin/adb');
  }

  return candidates;
}

async function probeAdbExecutable(candidate: string): Promise<{ ok: boolean; version: string | null }> {
  try {
    if (!fs.existsSync(candidate)) {
      return { ok: false, version: null };
    }
    const stat = fs.statSync(candidate);
    if (!stat.isFile()) {
      return { ok: false, version: null };
    }
    const { stdout } = await execFileAsync(candidate, ['version'], {
      timeout: 4000,
      windowsHide: true,
    });
    const firstLine = stdout.split(/\r?\n/).find((line) => line.trim().length > 0) || null;
    const versionMatch = stdout.match(/Version\s+([^\r\n]+)/i);
    const version = versionMatch ? versionMatch[1].trim() : firstLine;
    return { ok: true, version };
  } catch {
    return { ok: false, version: null };
  }
}

export async function resolveAdbBinary(customPath: string | null): Promise<AdbBinaryStatus> {
  const platform = process.platform;
  const candidates = getAdbCandidates(platform, process.env, os.homedir(), customPath);

  if (customPath) {
    const customProbe = await probeAdbExecutable(customPath);
    if (customProbe.ok) {
      return {
        available: true,
        path: customPath,
        version: customProbe.version,
        platform,
        customPath,
        candidatesChecked: candidates,
      };
    }
    return {
      available: false,
      path: null,
      version: null,
      platform,
      customPath,
      candidatesChecked: candidates,
      error: `Configured custom ADB path is not a valid executable: ${customPath}`,
    };
  }

  for (const candidate of candidates) {
    const probe = await probeAdbExecutable(candidate);
    if (probe.ok) {
      return {
        available: true,
        path: candidate,
        version: probe.version,
        platform,
        customPath: null,
        candidatesChecked: candidates,
      };
    }
  }

  return {
    available: false,
    path: null,
    version: null,
    platform,
    customPath: null,
    candidatesChecked: candidates,
    error: 'ADB executable was not found in PATH or standard Android SDK locations. Please locate adb manually.',
  };
}
