# IINA DLNA Browser

IINA plugin for discovering DLNA/UPnP servers, browsing their media libraries,
and opening compatible HTTP(S) video streams in IINA.

## Client: Install and Use

### Requirements

- macOS and IINA 1.4.0 or later.

Node.js is optional. When available, it enables automatic SSDP server
discovery. Without Node.js, enter the server's IPv4 address and the plugin
checks common device-description endpoints over HTTP, including MiniDLNA/
ReadyMedia, Plex, Universal Media Server, and Serviio patterns. These endpoints
vary by server configuration, so manual detection may not work with every
device. SOAP browsing uses the macOS-provided `/usr/bin/curl`; no separate
installation is needed. The plugin requests IINA's network and file-system
permissions. The manifest allows all domains because server addresses are
discovered dynamically on the local network.

To override automatic Node.js detection, enter the executable path in the
plugin's **Preferences** under **Settings → Plugins**. By default, the plugin
checks for `node` on IINA's `PATH`. If IINA was launched from Finder or the
Dock, its `PATH` may differ from Terminal; run `which node` in Terminal and
enter the returned path in the plugin preferences.

### Install

In IINA, open **Settings → Plugins**, enter `unbelll/iina_dlna_cl` in the
GitHub URL field, and install the plugin. Restart IINA after installation.

### Use

Choose **Plugin → Open DLNA Browser**, then select **Find servers**. Choose a
server, browse its folders, and select **Play** next to a video. **Back to
servers** returns from the server's root folder to the server list; **Back to
parent folder** moves up one level. A manually entered server IP is remembered
between IINA launches.

The **Settings** button opens quick settings for the Node.js path. The native
plugin Preferences page remains available under **Settings → Plugins**.

### Limitations

- SSDP search uses IPv4 multicast and a 3.5-second discovery window.
- Browsing requests the first 200 direct children of a folder.
- Playback requires the server to expose a direct HTTP(S) URL compatible with
  IINA/mpv. Transcoding and authenticated or vendor-specific DLNA behavior are
  not implemented.

## Developer: Build and Release

### Requirements

- macOS.
- Node.js 18 or later and npm.
- The macOS `zip` utility for creating `.iinaplgz` packages.
- IINA CLI only if you want to use `npm run link` for local development.

There are no npm package dependencies to install. Node.js is used to build and
test the plugin and to run SSDP discovery when available on a user's system.

### Build and Test

```sh
npm test
npm run build
npm run pack
```

`npm run build` generates the root files used by IINA's GitHub installer:
`main.js`, `global.js`, `dlna-http.js`, `node-runtime.js`,
`preferences.html`, and `ui/index.html`. Commit these generated files with the
source changes. The command also creates `dist/iina-dlna.iinaplugin`.

`npm run pack` creates `dist/iina-dlna.iinaplgz`.

For local development, run `npm run link`. The IINA CLI must be available at
`/Applications/IINA.app/Contents/MacOS/iina-plugin`, or its location can be
provided through `IINA_PLUGIN_CLI`.

### Release

Pushes and pull requests run the build and tests. To publish a release:

1. Update `version` in `Info.json` and `package.json`.
2. Increment the integer `ghVersion` in `Info.json`.
3. Run `npm test` and `npm run build`, then commit the generated root files.
4. Create and push a matching version tag, such as `v0.3.3`.

GitHub Actions builds the `.iinaplgz` package and attaches it to a GitHub
Release for each `v*` tag. The tag must match the version in `Info.json`.
