import { type ChildProcess, execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { CommandLogEntry, CommandResult, LogcatEntry } from '../../shared/types';
import { parseLogcatLine } from './parsers';

const MAX_LOG_ENTRIES = 300;

export interface RunOptions {
  serial?: string;
  timeoutMs?: number;
  recordInHistory?: boolean;
}

export class AdbRunner {
  private adbPath: string | null = null;
  private logs: CommandLogEntry[] = [];
  private listeners = new Set<(entry: CommandLogEntry) => void>();

  setAdbPath(adbPath: string | null) {
    this.adbPath = adbPath;
  }

  getAdbPath(): string | null {
    return this.adbPath;
  }

  getLogs(): CommandLogEntry[] {
    return [...this.logs];
  }

  clearLogs() {
    this.logs = [];
  }

  subscribeLogs(listener: (entry: CommandLogEntry) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitLog(entry: CommandLogEntry) {
    this.logs.unshift(entry);
    if (this.logs.length > MAX_LOG_ENTRIES) {
      this.logs.length = MAX_LOG_ENTRIES;
    }
    for (const listener of this.listeners) {
      listener(entry);
    }
  }

  private formatCommandString(args: string[]): string {
    const escaped = args.map((arg) => (/[\s"'\\]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg));
    return `adb ${escaped.join(' ')}`;
  }

  async run(args: string[], options: RunOptions = {}): Promise<CommandResult> {
    const fullArgs = options.serial ? ['-s', options.serial, ...args] : args;
    const commandStr = this.formatCommandString(fullArgs);
    const start = Date.now();

    if (!this.adbPath) {
      const durationMs = Date.now() - start;
      const result: CommandResult = {
        success: false,
        exitCode: -1,
        stdout: '',
        stderr: 'ADB executable not configured or not found.',
        command: commandStr,
        durationMs,
      };
      if (options.recordInHistory !== false) {
        this.emitLog({
          id: randomUUID(),
          timestamp: Date.now(),
          command: commandStr,
          args: fullArgs,
          serial: options.serial,
          exitCode: -1,
          durationMs,
          stdout: '',
          stderr: result.stderr,
          success: false,
        });
      }
      return result;
    }

    const adbExe = this.adbPath;

    return new Promise<CommandResult>((resolve) => {
      execFile(
        adbExe,
        fullArgs,
        {
          timeout: options.timeoutMs ?? 30_000,
          maxBuffer: 32 * 1024 * 1024,
          windowsHide: true,
        },
        (error, stdout, stderr) => {
          const durationMs = Date.now() - start;
          const outText = (stdout ?? '').toString().trimEnd();
          let errText = (stderr ?? '').toString().trimEnd();
          let exitCode = 0;

          if (error) {
            const errObj = error as NodeJS.ErrnoException & { code?: number | string; killed?: boolean };
            if (typeof errObj.code === 'number') {
              exitCode = errObj.code;
            } else {
              exitCode = 1;
            }
            if (!errText && errObj.message) {
              errText = errObj.killed ? 'Command timed out.' : errObj.message;
            }
          }

          const success = !error;
          const result: CommandResult = {
            success,
            exitCode,
            stdout: outText,
            stderr: errText,
            command: commandStr,
            durationMs,
          };

          if (options.recordInHistory !== false) {
            this.emitLog({
              id: randomUUID(),
              timestamp: Date.now(),
              command: commandStr,
              args: fullArgs,
              serial: options.serial,
              exitCode,
              durationMs,
              stdout: outText,
              stderr: errText,
              success,
            });
          }

          resolve(result);
        }
      );
    });
  }

  async runBinary(args: string[], options: RunOptions = {}): Promise<{ success: boolean; buffer?: Buffer; error?: string; durationMs: number }> {
    const fullArgs = options.serial ? ['-s', options.serial, ...args] : args;
    const commandStr = this.formatCommandString(fullArgs);
    const start = Date.now();

    if (!this.adbPath) {
      return { success: false, error: 'ADB executable not found.', durationMs: Date.now() - start };
    }

    const adbExe = this.adbPath;

    return new Promise((resolve) => {
      execFile(
        adbExe,
        fullArgs,
        {
          encoding: 'buffer',
          timeout: options.timeoutMs ?? 20_000,
          maxBuffer: 32 * 1024 * 1024,
          windowsHide: true,
        },
        (error, stdout, stderr) => {
          const durationMs = Date.now() - start;
          const stderrText = stderr ? stderr.toString('utf-8').trim() : '';

          if (options.recordInHistory !== false) {
            this.emitLog({
              id: randomUUID(),
              timestamp: Date.now(),
              command: commandStr,
              args: fullArgs,
              serial: options.serial,
              exitCode: error ? 1 : 0,
              durationMs,
              stdout: error ? '' : `<binary ${stdout?.length ?? 0} bytes>`,
              stderr: stderrText,
              success: !error,
            });
          }

          if (error) {
            resolve({
              success: false,
              error: stderrText || error.message,
              durationMs,
            });
            return;
          }

          resolve({
            success: true,
            buffer: stdout,
            durationMs,
          });
        }
      );
    });
  }
}

export class LogcatManager {
  private child: ChildProcess | null = null;
  private serial: string | null = null;
  private lineCounter = 0;
  private pendingLines: LogcatEntry[] = [];
  private flushTimer: NodeJS.Timeout | null = null;
  private remainder = '';

  constructor(
    private getAdbPath: () => string | null,
    private onBatch: (entries: LogcatEntry[]) => void,
    private onState: (state: { running: boolean; serial: string | null; error?: string }) => void
  ) {}

  start(serial: string, pid?: string | null): { started: boolean; error?: string } {
    this.stop();

    const adbPath = this.getAdbPath();
    if (!adbPath) {
      const error = 'ADB binary not found.';
      this.onState({ running: false, serial: null, error });
      return { started: false, error };
    }

    const args = ['-s', serial, 'logcat', '-v', 'threadtime', '-T', '200'];
    if (pid && /^\d+$/.test(pid.trim())) {
      args.push(`--pid=${pid.trim()}`);
    }

    this.serial = serial;
    this.remainder = '';
    const proc = spawn(adbPath, args, { windowsHide: true });
    this.child = proc;

    this.onState({ running: true, serial });

    this.flushTimer = setInterval(() => {
      this.flush();
    }, 120);

    proc.stdout.on('data', (chunk: Buffer) => {
      const text = this.remainder + chunk.toString('utf-8');
      const lines = text.split(/\r?\n/);
      this.remainder = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.trim()) continue;
        this.lineCounter += 1;
        this.pendingLines.push(parseLogcatLine(line, this.lineCounter));
      }
    });

    let errOutput = '';
    proc.stderr.on('data', (chunk: Buffer) => {
      errOutput += chunk.toString('utf-8');
    });

    proc.on('close', () => {
      const wasActive = this.child === proc;
      this.cleanupTimer();
      this.flush();
      if (wasActive) {
        this.child = null;
        this.serial = null;
        this.onState({
          running: false,
          serial: null,
          error: errOutput.trim() || undefined,
        });
      }
    });

    proc.on('error', (err) => {
      if (this.child === proc) {
        this.stop();
        this.onState({ running: false, serial: null, error: err.message });
      }
    });

    return { started: true };
  }

  private flush() {
    if (this.pendingLines.length === 0) return;
    const batch = this.pendingLines.splice(0, this.pendingLines.length);
    this.onBatch(batch);
  }

  private cleanupTimer() {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
  }

  stop() {
    this.cleanupTimer();
    this.flush();
    if (this.child) {
      const proc = this.child;
      this.child = null;
      this.serial = null;
      try {
        proc.kill();
      } catch {
        // Process already exited.
      }
      this.onState({ running: false, serial: null });
    }
  }

  getCurrentSerial(): string | null {
    return this.serial;
  }
}
