# ADB UI — Cross-Platform Device & App Studio

Desktop workbench for Android Debug Bridge (ADB) built with **Electron**, **React 19**, **TypeScript**, and **Tailwind CSS**, supporting **Windows** and **macOS**.

## Features

- **Connected Devices Overview**: Live count & status of USB, Wi-Fi, and Emulator devices (`device`, `unauthorized`, `offline`, `recovery`, `bootloader`), plus ADB server controls (`start-server`, `kill-server`, restart) and Wireless ADB (`connect`, `pair`, `disconnect`).
- **Cross-Platform ADB Detection**: Automatically locates `adb.exe` on Windows (`PATH`, `ANDROID_HOME`, `%LOCALAPPDATA%\Android\Sdk\platform-tools`) and `adb` on macOS (`~/Library/Android/sdk/platform-tools`, `/opt/homebrew/bin`, `/usr/local/bin`, `PATH`), with manual override in Settings.
- **Device-Level ADB Services**:
  - Hardware & OS specs (`getprop`, battery level/status, IP address, resolution/DPI).
  - Install APK (`adb install -r`), Capture & save PNG screenshots (`exec-out screencap -p`).
  - Reboot targets (`system`, `recovery`, `bootloader`, `fastboot`), Enable wireless TCP/IP (`adb tcpip 5555`).
  - Remote hardware keys, text input, deep-link URI launcher, Stay Awake toggle, file Push/Pull, interactive `adb shell` runner, and live **Logcat** stream.
- **Installed Apps & App-Level ADB Services**:
  - Filterable list of installed packages (`User`, `All`, `System`, `Disabled`).
  - App Inspector: version, min/target SDK, UID, installer, APK path, data directory, and runtime/install permissions.
  - App actions: Launch, Force Stop, Clear Data (`pm clear`), Extract/Pull APK, Enable/Disable, Open App Info UI, Grant/Revoke runtime permissions, App-PID filtered Logcat, and Uninstall (with optional `-k` keep data).
- **ADB Command Console**: Collapsible audit log of executed ADB commands with duration, exit code, stdout/stderr, and raw `adb` command execution.

## Development

```bash
npm install
npm run dev
```

## Testing & Verification

```bash
npm run typecheck
npm test
npm run build
```

## Packaging (Windows & macOS)

```bash
# Build Windows NSIS installer + portable executable
npm run dist:win

# Build macOS universal DMG + ZIP (run on macOS)
npm run dist:mac
```
