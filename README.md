<p align="center">
  <img src="assets/icon-preview.png" width="128" height="128" alt="YouBar Icon" />
</p>

<h1 align="center">YouBar</h1>

<p align="center">
  <strong>YouTube Music in your Mac menu bar</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-macOS-000?logo=apple&logoColor=white" alt="macOS" />
  <img src="https://img.shields.io/badge/electron-30-47848F?logo=electron&logoColor=white" alt="Electron 30" />
  <img src="https://img.shields.io/badge/license-MIT-green" alt="MIT License" />
</p>

---

YouBar is a lightweight menu bar app that puts YouTube Music at your fingertips. Click the tray icon, control playback, search songs, browse your library — all without leaving whatever you're working on.

## ✨ Features

- 🎵 **Menu bar player** — Play/pause, skip, seek, and volume from a sleek popover panel
- 🔍 **Search** — Find songs directly from the menu bar using YouTube Music's API
- 📚 **Library** — Browse your Liked Songs with infinite scroll pagination
- 🎨 **Real-time visualizer** — Live audio-reactive frequency bars
- 🔊 **Audio enhancement** — Built-in bass boost and dynamic compression
- 🚫 **Ad blocking** — Network-level + DOM-level ad removal
- ⌨️ **Media keys** — System-wide play/pause, next, previous track support
- 🎯 **Queue management** — View and jump to songs in the current queue
- 🌙 **Dark mode** — Native macOS vibrancy with frosted glass effect
- 💻 **Universal** — Runs on both Intel (x64) and Apple Silicon (arm64) Macs

## 📦 Installation

### Download (Recommended)

1. Go to the [Releases](https://github.com/sruthik27/youbar/releases/latest) page
2. Download the DMG for your Mac:
   - **Apple Silicon** (M1/M2/M3/M4): `youbar-1.0.0-arm64.dmg`
   - **Intel**: `youbar-1.0.0.dmg`
3. Open the DMG and drag **YouBar** to your **Applications** folder
4. On first launch: **Right-click → Open → Open** (required once since the app isn't signed with an Apple Developer ID)

### Build from Source

```bash
git clone https://github.com/sruthik27/youbar.git
cd youbar
npm install
npm start        # Run in development
npm run build    # Build DMG for distribution
```

## 🚀 Getting Started

1. Launch YouBar — it appears as an icon in your menu bar
2. **Click** the tray icon to open the player panel
3. **Right-click** the tray icon → **Show Player (Sign In)** to sign into your Google account
4. Once signed in, hide the player window and use the panel for everything

## 🛠️ Tech Stack

- [Electron](https://www.electronjs.org/) 30
- YouTube Music (via embedded BrowserWindow)
- Web Audio API (visualizer + audio processing)
- YouTube Internal API (search + library)

## 📄 License

[MIT](LICENSE) © sruthik
