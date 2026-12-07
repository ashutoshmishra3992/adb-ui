import { ChevronDown, Copy, Play, Terminal, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { CommandLogEntry, CommandResult } from '../../shared/types';

interface CommandConsoleProps {
  open: boolean;
  logs: CommandLogEntry[];
  selectedSerial: string | null;
  onClose: () => void;
  onClearLogs: () => void;
  onRunRawAdb: (args: string[], useSelectedDevice: boolean) => Promise<CommandResult>;
}

/** Splits an arbitrary argument string respecting simple single/double quotes. */
function splitArgs(input: string): string[] {
  const args: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current) {
        args.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current) args.push(current);
  return args;
}

export function CommandConsole({
  open,
  logs,
  selectedSerial,
  onClose,
  onClearLogs,
  onRunRawAdb,
}: CommandConsoleProps) {
  const [rawInput, setRawInput] = useState('');
  const [targetSelected, setTargetSelected] = useState(true);
  const [running, setRunning] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = rawInput.trim().replace(/^adb\s+/i, '');
    const args = splitArgs(cleaned);
    if (args.length === 0 || running) return;
    setRunning(true);
    try {
      await onRunRawAdb(args, targetSelected && !!selectedSerial);
      setRawInput('');
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="flex h-64 shrink-0 flex-col border-t border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/70 px-4 py-2">
        <div className="flex items-center gap-2">
          <Terminal className="h-3.5 w-3.5 text-emerald-600" />
          <span className="text-xs font-semibold text-slate-800">ADB Command Console</span>
          <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
            {logs.length}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="mx-4 flex flex-1 items-center gap-2">
          <div className="flex flex-1 items-center rounded-lg border border-slate-300 bg-white px-2.5 focus-within:border-emerald-500">
            <span className="mr-1.5 font-mono text-[11px] font-semibold text-emerald-700">adb</span>
            <input
              type="text"
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder="devices -l  |  shell getprop ro.product.model"
              className="flex-1 bg-transparent py-1 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          {selectedSerial && (
            <label className="flex items-center gap-1.5 text-[11px] whitespace-nowrap text-slate-600">
              <input
                type="checkbox"
                checked={targetSelected}
                onChange={(e) => setTargetSelected(e.target.checked)}
                className="rounded border-slate-300 bg-white text-emerald-600"
              />
              Target {selectedSerial}
            </label>
          )}

          <button
            type="submit"
            disabled={running || !rawInput.trim()}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-500 disabled:opacity-50"
          >
            <Play className="h-3 w-3" />
            Run
          </button>
        </form>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onClearLogs}
            title="Clear console history"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/60 hover:text-slate-800"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Collapse console"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/60 hover:text-slate-800"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto p-3 font-mono text-[11px]">
        {logs.length === 0 ? (
          <div className="flex h-full items-center justify-center text-slate-400">
            Executed ADB commands and their outputs will appear here.
          </div>
        ) : (
          logs.map((entry) => (
            <div
              key={entry.id}
              className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                      entry.success
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-rose-200 bg-rose-50 text-rose-700'
                    }`}
                  >
                    {entry.success ? 'OK' : `ERR ${entry.exitCode}`}
                  </span>
                  <span className="truncate font-medium text-slate-900">{entry.command}</span>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-[10px] text-slate-500">
                  <span>{entry.durationMs}ms</span>
                  <span>{new Date(entry.timestamp).toLocaleTimeString()}</span>
                  <button
                    type="button"
                    title="Copy command"
                    onClick={() => navigator.clipboard.writeText(entry.command)}
                    className="rounded p-0.5 hover:bg-slate-200 hover:text-slate-800"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                </div>
              </div>
              {(entry.stdout || entry.stderr) && (
                <pre className="mt-1.5 max-h-24 overflow-auto whitespace-pre-wrap text-slate-600">
                  {[entry.stdout, entry.stderr].filter(Boolean).join('\n')}
                </pre>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
