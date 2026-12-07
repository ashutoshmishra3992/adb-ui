import { FolderOpen, RotateCcw, Wifi, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AdbBinaryStatus, CommandResult } from '../../shared/types';

interface WirelessModalProps {
  open: boolean;
  onClose: () => void;
  onConnect: (address: string) => Promise<CommandResult>;
  onPair: (address: string, code: string) => Promise<CommandResult>;
  onDisconnectAll: () => Promise<CommandResult>;
}

export function WirelessModal({
  open,
  onClose,
  onConnect,
  onPair,
  onDisconnectAll,
}: WirelessModalProps) {
  const [mode, setMode] = useState<'connect' | 'pair'>('connect');
  const [address, setAddress] = useState('');
  const [pairingCode, setPairingCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!address.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res =
        mode === 'connect'
          ? await onConnect(address.trim())
          : await onPair(address.trim(), pairingCode.trim());
      const text = [res.stdout, res.stderr].filter(Boolean).join('\n') || (res.success ? 'Success' : 'Failed');
      const ok = res.success && !/unable to connect|failed|cannot connect/i.test(text);
      setFeedback({ ok, text });
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnectAll = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await onDisconnectAll();
      setFeedback({
        ok: res.success,
        text: [res.stdout, res.stderr].filter(Boolean).join('\n') || 'Disconnected all wireless devices.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600 ring-1 ring-sky-200">
              <Wifi className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Wireless ADB</h2>
              <p className="text-xs text-slate-500">Connect or pair over Wi-Fi</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('connect');
                setFeedback(null);
              }}
              className={`rounded-lg py-1.5 text-xs font-medium transition ${
                mode === 'connect'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Connect (IP:Port)
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('pair');
                setFeedback(null);
              }}
              className={`rounded-lg py-1.5 text-xs font-medium transition ${
                mode === 'pair'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pair (Android 11+)
            </button>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              {mode === 'connect' ? 'Device IP & Port' : 'Pairing IP & Port'}
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={mode === 'connect' ? '192.168.1.42:5555' : '192.168.1.42:37891'}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
              autoFocus
            />
          </div>

          {mode === 'pair' && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Wi-Fi Pairing Code</label>
              <input
                type="text"
                value={pairingCode}
                onChange={(e) => setPairingCode(e.target.value)}
                placeholder="6-digit code shown on device"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
              />
            </div>
          )}

          {feedback && (
            <div
              className={`rounded-lg border px-3 py-2 font-mono text-xs whitespace-pre-wrap ${
                feedback.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={handleDisconnectAll}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Disconnect All
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={busy || !address.trim() || (mode === 'pair' && !pairingCode.trim())}
                className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-sky-500 disabled:opacity-50"
              >
                {busy ? 'Working...' : mode === 'connect' ? 'Connect' : 'Pair Device'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

interface AdbSettingsModalProps {
  open: boolean;
  status: AdbBinaryStatus | null;
  onClose: () => void;
  onSetCustomPath: (path: string | null) => Promise<void>;
  onPickBinary: () => Promise<string | null>;
}

export function AdbSettingsModal({
  open,
  status,
  onClose,
  onSetCustomPath,
  onPickBinary,
}: AdbSettingsModalProps) {
  const [inputPath, setInputPath] = useState(status?.customPath || status?.path || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setInputPath(status?.customPath || status?.path || '');
    }
  }, [open, status?.customPath, status?.path]);

  if (!open) return null;

  const handleBrowse = async () => {
    const picked = await onPickBinary();
    if (picked) {
      setInputPath(picked);
      setSaving(true);
      try {
        await onSetCustomPath(picked);
      } finally {
        setSaving(false);
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSetCustomPath(inputPath.trim() || null);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    try {
      await onSetCustomPath(null);
      setInputPath('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">ADB Binary Configuration</h2>
            <p className="text-xs text-slate-500">
              Platform: <span className="font-mono text-slate-700">{status?.platform ?? 'unknown'}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 p-5">
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs ${
              status?.available
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <div className="font-semibold">
              {status?.available ? 'ADB Executable Ready' : 'ADB Executable Not Found'}
            </div>
            {status?.path && <div className="mt-1 font-mono text-[11px] break-all">{status.path}</div>}
            {status?.version && <div className="mt-0.5 text-[11px] opacity-80">Version: {status.version}</div>}
            {status?.error && <div className="mt-1 text-[11px]">{status.error}</div>}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">Custom ADB Executable Path</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={inputPath}
                onChange={(e) => setInputPath(e.target.value)}
                placeholder={
                  status?.platform === 'win32'
                    ? 'C:\\Users\\...\\Android\\Sdk\\platform-tools\\adb.exe'
                    : '~/Library/Android/sdk/platform-tools/adb'
                }
                className="flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={handleBrowse}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Browse
              </button>
            </div>
          </div>

          {status?.candidatesChecked && status.candidatesChecked.length > 0 && (
            <div>
              <div className="mb-1 text-[11px] font-medium text-slate-500">Auto-detection locations checked</div>
              <div className="max-h-28 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] text-slate-600">
                {status.candidatesChecked.map((c) => (
                  <div key={c} className="truncate py-0.5">
                    {c}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Auto-Detect
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-500 disabled:opacity-50"
              >
                {saving ? 'Checking...' : 'Apply Path'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  extraCheckboxLabel?: string;
  onCancel: () => void;
  onConfirm: (extraChecked: boolean) => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  danger = false,
  extraCheckboxLabel,
  onCancel,
  onConfirm,
}: ConfirmModalProps) {
  const [checked, setChecked] = useState(false);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <p className="mt-2 text-xs leading-relaxed text-slate-600">{description}</p>

        {extraCheckboxLabel && (
          <label className="mt-3 flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="rounded border-slate-300 bg-white text-emerald-600"
            />
            {extraCheckboxLabel}
          </label>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setChecked(false);
              onCancel();
            }}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              const val = checked;
              setChecked(false);
              onConfirm(val);
            }}
            className={`rounded-lg px-4 py-1.5 text-xs font-semibold shadow-2xs ${
              danger
                ? 'bg-rose-600 text-white hover:bg-rose-500'
                : 'bg-emerald-600 text-white hover:bg-emerald-500'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
