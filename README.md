<p align="center"><img src="assets/logo-badge.svg" width="140" alt="Big A Lumber and Hardware logo"></p>

# Lumber POS

<!-- download:start -->
## Download Lumber POS

| Your computer | Download |
|---|---|
| **Windows 10 / 11** (almost every PC) | [Lumber POS for Windows](https://github.com/Danncode10/lumber-pos/releases/latest/download/lumber-pos-windows-x64-setup.exe) |
| Windows 10, 32-bit (old PCs only) | [Lumber POS for Windows 32-bit](https://github.com/Danncode10/lumber-pos/releases/latest/download/lumber-pos-windows-x86-setup.exe) |
| **Mac** (Apple Silicon and Intel, macOS 10.15+) | [Lumber POS for Mac](https://github.com/Danncode10/lumber-pos/releases/latest/download/lumber-pos-mac.dmg) |
| **Linux** (most distributions, updates itself) | [Lumber POS AppImage](https://github.com/Danncode10/lumber-pos/releases/latest/download/lumber-pos-linux.AppImage) |
| Linux Debian / Ubuntu package (no self-update) | [Lumber POS .deb](https://github.com/Danncode10/lumber-pos/releases/latest/download/lumber-pos-linux.deb) |

Not sure which Windows? Settings → System → About → "System type". Choose 32-bit only if it says "32-bit operating system".

**Installing the first time**

- **Windows:** open the downloaded file. If a blue "Windows protected your PC" box appears, click **More info → Run anyway**. No admin password needed.
- **Mac:** open the `.dmg`, drag the app onto the **Applications** folder, then eject the `.dmg` and open the app from **Applications** (not from the installer window, or it can't update itself). The first time, macOS says it "could not verify" the app: click **Done** (not Move to Trash), open **System Settings → Privacy & Security**, scroll down, click **Open Anyway**, then confirm.
- **Linux (AppImage):** right-click the file → Properties → Permissions → allow running it as a program (or `chmod +x`), then double-click it.

After that, the app tells you when an update is ready: click **Update and restart**. Your data is kept.
<!-- download:end -->


Point of sale for lumber and hardware stores in the Philippines: sell at the counter, print sales slips, track stock (lumber by board foot), and see each day's sales. Works offline on Windows, Mac and Linux.

## For developers

Built from rust-template: Tauri 2 (Rust) + React + TypeScript, one codebase for macOS, Windows and Linux.

```bash
pnpm install
pnpm dev        # run the app
pnpm verify     # every check CI runs
pnpm release    # on main: verify, then push = update every installed copy
```

Rules: [docs/RULES.md](docs/RULES.md) · Updates and installing: [docs/UPDATES.md](docs/UPDATES.md) · Features: [docs/FEATURES.md](docs/FEATURES.md) · Finding your way around: [docs/NAVIGATION.md](docs/NAVIGATION.md)

## Privacy

The only network request is the update check (it sends the app version and OS). Your data stays on your computer.
If the admin turns on tablets (Utility → Connected Devices), the program also answers tablets on the shop's own Wi-Fi; nothing is sent outside the shop.
