import * as fs from 'node:fs';
import * as path from 'node:path';

export interface AppSettings {
  customAdbPath: string | null;
}

const DEFAULT_SETTINGS: AppSettings = {
  customAdbPath: null,
};

export class SettingsStore {
  private filePath: string;
  private cache: AppSettings | null = null;

  constructor(userDataDir: string) {
    this.filePath = path.join(userDataDir, 'adb-ui-settings.json');
  }

  load(): AppSettings {
    if (this.cache) return this.cache;
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<AppSettings>;
        this.cache = {
          customAdbPath: typeof parsed.customAdbPath === 'string' && parsed.customAdbPath.trim()
            ? parsed.customAdbPath.trim()
            : null,
        };
        return this.cache;
      }
    } catch {
      // Ignore corrupt settings file and reset to defaults.
    }
    this.cache = { ...DEFAULT_SETTINGS };
    return this.cache;
  }

  save(next: Partial<AppSettings>): AppSettings {
    const current = this.load();
    const updated: AppSettings = {
      ...current,
      ...next,
    };
    this.cache = updated;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(updated, null, 2), 'utf-8');
    } catch {
      // Non-fatal if settings directory cannot be written.
    }
    return updated;
  }
}
