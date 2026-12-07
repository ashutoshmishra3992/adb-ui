import { Cpu, Laptop, Smartphone, Unplug, Usb, Wifi } from 'lucide-react';
import type { AdbDevice } from '../../shared/types';

interface DeviceSidebarProps {
  devices: AdbDevice[];
  selectedSerial: string | null;
  onSelectDevice: (serial: string) => void;
  onDisconnectWifi: (serial: string) => void;
  onOpenWireless: () => void;
}

const STATE_STYLES: Record<string, { label: string; classes: string }> = {
  device: { label: 'Ready', classes: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  unauthorized: { label: 'Unauthorized', classes: 'bg-amber-50 text-amber-800 border-amber-200' },
  authorizing: { label: 'Authorizing', classes: 'bg-amber-50 text-amber-800 border-amber-200' },
  offline: { label: 'Offline', classes: 'bg-rose-50 text-rose-700 border-rose-200' },
  recovery: { label: 'Recovery', classes: 'bg-purple-50 text-purple-700 border-purple-200' },
  sideload: { label: 'Sideload', classes: 'bg-sky-50 text-sky-700 border-sky-200' },
  bootloader: { label: 'Bootloader', classes: 'bg-orange-50 text-orange-700 border-orange-200' },
  unknown: { label: 'Unknown', classes: 'bg-slate-100 text-slate-700 border-slate-200' },
};

export function DeviceSidebar({
  devices,
  selectedSerial,
  onSelectDevice,
  onDisconnectWifi,
  onOpenWireless,
}: DeviceSidebarProps) {
  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-slate-200 bg-slate-50/70">
      <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
            Connected Devices
          </span>
        </div>
        <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 shadow-2xs">
          {devices.length}
        </span>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
        {devices.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <Smartphone className="h-5 w-5" />
            </div>
            <p className="text-xs font-semibold text-slate-800">No devices detected</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              Plug in a device with USB Debugging enabled, start an Android Emulator, or connect over Wi-Fi.
            </p>
            <button
              type="button"
              onClick={onOpenWireless}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100"
            >
              <Wifi className="h-3.5 w-3.5" />
              Connect Wi-Fi Device
            </button>
          </div>
        ) : (
          devices.map((device) => {
            const isSelected = device.serial === selectedSerial;
            const badge = STATE_STYLES[device.state] || STATE_STYLES.unknown;
            const ConnectionIcon =
              device.connectionType === 'wifi'
                ? Wifi
                : device.connectionType === 'emulator'
                  ? Laptop
                  : Usb;

            return (
              <div
                key={device.serial}
                role="button"
                tabIndex={0}
                onClick={() => onSelectDevice(device.serial)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectDevice(device.serial);
                  }
                }}
                className={`group relative cursor-pointer rounded-xl border p-3 transition ${
                  isSelected
                    ? 'border-emerald-500 bg-white shadow-sm ring-2 ring-emerald-500/15'
                    : 'border-slate-200 bg-white/80 hover:border-slate-300 hover:bg-white hover:shadow-2xs'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        isSelected
                          ? 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200'
                          : 'bg-slate-100 text-slate-500 group-hover:text-slate-700'
                      }`}
                    >
                      <ConnectionIcon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900">
                        {device.model || device.device || device.serial}
                      </div>
                      <div className="truncate font-mono text-[11px] text-slate-500">{device.serial}</div>
                    </div>
                  </div>

                  {device.connectionType === 'wifi' && (
                    <button
                      type="button"
                      title="Disconnect wireless device"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDisconnectWifi(device.serial);
                      }}
                      className="rounded-md p-1 text-slate-400 opacity-0 transition group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Unplug className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${badge.classes}`}>
                    {badge.label}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400 uppercase">
                    <Cpu className="h-2.5 w-2.5" />
                    {device.connectionType}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
