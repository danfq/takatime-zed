<div align="center">

<img width="160" alt="TakaTime" src="https://raw.githubusercontent.com/Rtarun3606k/TakaTime/main/public/TakatimeLogo.png" />

# TakaTime for Zed

**Self-hosted coding time tracking for [Zed](https://zed.dev), powered by [TakaTime](https://github.com/Rtarun3606k/TakaTime).**

Your editor, your database, your data.

<br>

[![npm](https://img.shields.io/npm/v/takatime-ls?style=for-the-badge&logo=npm&logoColor=white&label=takatime-ls&color=CB3837)](https://www.npmjs.com/package/takatime-ls)
[![License](https://img.shields.io/badge/License-GPL--3.0--only-blue?style=for-the-badge)](LICENSE)
[![Zed](https://img.shields.io/badge/Zed-Extension-084CCF?style=for-the-badge&logo=zedindustries&logoColor=white)](https://zed.dev/extensions)

![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Bun](https://img.shields.io/badge/Bun-000000?style=flat-square&logo=bun&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=flat-square&logo=mongodb&logoColor=white)

</div>

<br>

## ✨ Features

- **Zero setup in Zed:** install the extension, point it at your TakaWeb or a MongoDB and start coding.
- **Accurate time:** counts the real time between your edits and skips idle gaps, instead of crediting a fixed block per keystroke.
- **Every language:** tracks any file Zed can open, from Rust to Markdown.
- **Self-hosted:** heartbeats go straight to your own MongoDB, nothing passes through a third party.
- **TakaWeb ready:** log to your own [TakaWeb](https://github.com/danfq/TakaWeb) over HTTPS with just its address and a device token, no database credentials on your machine.
- **Shared setup:** uses the same `~/.takatime.json` and binaries as the TakaTime plugins for VS Code, JetBrains and Neovim.
- **Offline friendly:** failed uploads are retried, and setup quietly retries in the background until you're back online.
- **Always up to date:** new upstream TakaTime releases are picked up automatically.

## 📋 Requirements

- [Zed](https://zed.dev)
- A [TakaWeb](https://github.com/danfq/TakaWeb) instance (see [Logging to TakaWeb](#-logging-to-takaweb)), or a MongoDB instance, local or hosted (see [Setting up MongoDB](#-setting-up-mongodb))
- One of the supported platforms:

| Platform | Architecture                       |
| -------- | ---------------------------------- |
| Linux    | x64                                |
| macOS    | x64, Apple Silicon                 |
| Windows  | x64, ARM64 (through x64 emulation) |

## 🚀 Installation

1. Open Zed's extensions page (`zed: extensions`).
2. Search for **TakaTime** and click **Install**.
3. Open any file. TakaTime creates `~/.takatime.json` and asks you where to log: your TakaWeb, or your MongoDB.

## ⚙️ Configuration

TakaTime reads its settings from `~/.takatime.json`, shared with every other TakaTime plugin:

```json
{
  "TAKAWEB_URL": "https://taka.example.com",
  "TAKAWEB_TOKEN": "takaweb_...",
  "MONGO_URI": "",
  "VERSION": "v2.3.1"
}
```

| Key             | Description                                                                              |
| --------------- | ---------------------------------------------------------------------------------------- |
| `TAKAWEB_URL`   | Your TakaWeb address. With `TAKAWEB_TOKEN`, logs go there instead of to `MONGO_URI`.     |
| `TAKAWEB_TOKEN` | The token TakaWeb gave this device.                                                      |
| `MONGO_URI`     | Your MongoDB connection string (`mongodb://` or `mongodb+srv://`), used without TakaWeb. |
| `VERSION`       | The TakaTime binary version in use. Managed automatically, no need to touch it.          |

Set either the two TakaWeb keys or `MONGO_URI`. Changes are picked up within a few seconds, without restarting Zed.

> [!TIP]
> TakaTime always writes to the `takatime` database. Give it a dedicated user with the `readWrite` role on that database instead of your admin credentials.

## 🌐 Logging to TakaWeb

[TakaWeb](https://github.com/danfq/TakaWeb) is a self-hosted dashboard for your TakaTime data. With its bridge on, Zed logs to it over HTTPS, so your database never has to be reachable from your machine.

1. On the server, create a token for this device:

   ```sh
   docker compose exec takaweb takaweb token create laptop
   ```

2. Set `TAKAWEB_URL` and `TAKAWEB_TOKEN` in `~/.takatime.json`.

That's it. TakaTime checks the connection right away and tells you if the token is refused. The address has to use `https://`, except for `localhost`.

- **Your token stays private:** once `~/.takatime.json` holds a token, TakaTime makes it readable by you only.
- **Nothing is lost offline:** logs wait in TakaTime's queue on your machine until TakaWeb takes them.
- **One token per device:** a lost laptop can be cut off on the server with `takaweb token revoke`, without touching your other machines.

## 🗄️ Setting up MongoDB

<details>
<summary><b>Local, with Docker</b></summary>

<br>

```sh
docker run -d --name takatime-mongo --restart unless-stopped \
  -p 127.0.0.1:27017:27017 -v takatime-mongo:/data/db mongo:8
```

Then set `"MONGO_URI": "mongodb://localhost:27017"`.

</details>

<details>
<summary><b>Self-hosted, on a VPS</b></summary>

<br>

1. Create a MongoDB instance (for example as a [Coolify](https://coolify.io) database resource) and expose it on a non-default port.
2. Restrict that port to your own IPs with your provider's firewall, or reach it through a VPN such as Tailscale. Docker-published ports bypass `ufw`.
3. Create a dedicated user:

   ```sh
   mongosh "<admin connection string>" --eval '
     db.getSiblingDB("takatime").createUser({
       user: "takatime",
       pwd: "<long random password>",
       roles: [{ role: "readWrite", db: "takatime" }]
     })'
   ```

4. Use `mongodb://takatime:<password>@<host>:<port>/takatime?authSource=takatime`, percent-encoding any special characters in the password.

</details>

<details>
<summary><b>Hosted, with MongoDB Atlas</b></summary>

<br>

Create a free cluster on [MongoDB Atlas](https://www.mongodb.com/atlas), add a database user and copy the `mongodb+srv://` connection string it gives you.

</details>

## 📦 Running a specific release

By default, the extension installs the latest [`takatime-ls`](https://www.npmjs.com/package/takatime-ls) from npm. To run a specific version instead, for example to stay on one you know works, every [GitHub release](https://github.com/danfq/takatime-zed/releases) also carries the language server as a single file, `takatime-ls.js`.

The extension still has to be [installed](#-installation), as these settings only change what it launches.

1. Download it and check it arrived intact:

   ```sh
   mkdir -p ~/.takatime/ls && cd ~/.takatime/ls
   curl -fsSLO https://github.com/danfq/takatime-zed/releases/download/v1.1.0/takatime-ls.js
   curl -fsSLO https://github.com/danfq/takatime-zed/releases/download/v1.1.0/takatime-ls.js.sha256
   shasum -a 256 -c takatime-ls.js.sha256
   ```

2. Point Zed at it in `settings.json`, using the full path to the file:

   ```json
   "lsp": {
     "takatime": {
       "binary": {
         "path": "node",
         "arguments": ["/Users/you/.takatime/ls/takatime-ls.js", "--stdio"]
       }
     }
   }
   ```

3. Restart the language server (`editor: restart language server`).

This runs it on your own Node.js, so you need Node.js 18 or newer on your `PATH`. If Zed can't find it, set `path` to the full path that `which node` prints. To update, download the newer release over the old file. Remove the `lsp.takatime` block to go back to the latest version from npm.

> [!TIP]
> Releases after v1.1.0 are attested by the workflow that built them. With the [GitHub CLI](https://cli.github.com), check that a file really came from this repository with `gh attestation verify takatime-ls.js -R danfq/takatime-zed`.

## 📊 Dashboard

TakaTime comes with a terminal dashboard. Add it as a Zed task in `~/.config/zed/tasks.json`:

```json
[
  {
    "label": "TakaTime: Dashboard",
    "command": "~/.takatime/bin/taka-dashboard-$(jq -r .VERSION ~/.takatime.json) -MongoDBString \"$(jq -r .MONGO_URI ~/.takatime.json)\"",
    "use_new_terminal": true,
    "allow_concurrent_runs": false,
    "reveal": "always"
  }
]
```

Then run `task: spawn` and pick **TakaTime: Dashboard**. Add `-theme` with `dark`, `light`, `dracula`, `nord`, `gruvbox`, `monokai` or `cyberpunk` to change its look.

> [!NOTE]
> The task uses [`jq`](https://jqlang.org) to read your config, so the URI never has to live in `tasks.json`.

## 🔍 How it works

Zed extensions run in a WebAssembly sandbox with no access to editor events, so TakaTime registers a small language server for every language and tracks activity from there.

```mermaid
flowchart LR
    zed["Zed"] -- "LSP over stdio" --> ls["takatime-ls<br/>(Node)"]
    ls -- "spawns" --> upload["taka-upload<br/>(Go)"]
    upload -- "inserts" --> mongo[("MongoDB")]
    upload -. "inserts, with TakaWeb" .-> gateway["gateway<br/>(in takatime-ls)"]
    gateway -- "HTTPS, device token" --> takaweb["TakaWeb"]
    takaweb -- "inserts" --> mongo
    dashboard["taka-dashboard<br/>(Go)"] -- "reads" --> mongo
```

1. The extension installs [`takatime-ls`](https://www.npmjs.com/package/takatime-ls) from npm and runs it on Zed's bundled Node.
2. On first run, `takatime-ls` downloads the pinned TakaTime binaries into `~/.takatime/bin`.
3. Every edit and save adds the time since your last activity, skipping gaps longer than 2 minutes.
4. Tracked time is uploaded through `taka-upload` every minute, when you switch files and when Zed shuts down.
5. With TakaWeb set, `takatime-ls` runs a small gateway on `127.0.0.1` that stands in for MongoDB: `taka-upload` talks to it as usual, and it sends the logs on to TakaWeb. It takes nothing but new logs. When Zed closes, the language server waits a few seconds for the last upload, so it still goes through the gateway.

### What gets sent

Only the file path, project name, duration, editor name and timestamp. **File contents are never read or sent.**

## 🩺 Troubleshooting

| Problem                                                        | Fix                                                                                   |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| "Set TAKAWEB_URL and TAKAWEB_TOKEN, or MONGO_URI" notification | Set where to log in `~/.takatime.json`, see [Configuration](#-configuration).         |
| "TakaWeb refused TAKAWEB_TOKEN"                                | The token is wrong or was revoked. Create a new one with `takaweb token create`.      |
| "Has to be an https:// address"                                | Use your TakaWeb's `https://` address. Plain `http://` only works for `localhost`.    |
| "TakaWeb isn't taking logs right now"                          | Turn on the bridge on your TakaWeb, see its guide. Logs are kept until then.          |
| "Isn't a valid MongoDB connection string"                      | The URI must start with `mongodb://` or `mongodb+srv://`.                             |
| "Couldn't install binaries"                                    | Check your connection. TakaTime retries every 5 minutes on its own.                   |
| No time showing up                                             | Run `dev: open language server logs`, pick `takatime` and look for `takatime active`. |

## 🛠️ Development

### Prerequisites

- [Rust](https://rustup.rs) installed through `rustup` (Zed needs it to compile dev extensions)
- [Bun](https://bun.sh)

### Project layout

```
takatime-zed/
├── extension.toml       # Zed extension manifest
├── src/lib.rs           # WASM shim: installs and launches takatime-ls
├── takatime-ls/         # the language server, published to npm
│   ├── src/
│   │   ├── server.ts    # LSP entry
│   │   └── lib/         # config, setup, binaries, heartbeats and the TakaWeb bridge
│   ├── tests/           # bun tests, with recorded taka-upload traffic in fixtures/wire
│   └── scripts/wire/    # records what taka-upload sends to MongoDB
└── scripts/             # release tooling
```

### Running locally

1. Build the language server:

   ```sh
   cd takatime-ls
   bun install
   bun run build
   ```

2. Point Zed at your local build in `settings.json`:

   ```json
   "lsp": {
     "takatime": {
       "binary": {
         "path": "node",
         "arguments": ["/absolute/path/to/takatime-ls/dist/server.js", "--stdio"]
       }
     }
   }
   ```

3. Run `zed: install dev extension` and pick this folder.

Logs from the language server show up under `dev: open language server logs`.

### Testing

```sh
cd takatime-ls
bun run test
```

Some tests run the real `taka-upload` when it is in `~/.takatime/bin`, and are skipped otherwise.

`tests/fixtures/wire` holds real traffic between `taka-upload` and MongoDB, which the bridge's tests are checked against. To record it again, for example after a TakaTime update (needs Docker):

```sh
bun run wire:record           # every scenario
bun run wire:record rejected  # only some
```

It runs a throwaway MongoDB on `127.0.0.1:27018` and removes it again once done.

### Releasing

Versions are kept in sync across `extension.toml`, `Cargo.toml`, `Cargo.lock` and `takatime-ls/package.json`:

```sh
scripts/bump-version.sh <patch|minor|major|x.y.z>
```

Pushing a version change to `main` stages `takatime-ls` on npm, creates a GitHub release with the bundled language server attached (plus its checksum and a build attestation) and opens a pull request on [zed-industries/extensions](https://github.com/zed-industries/extensions). The staged version goes public once a maintainer approves it with 2FA:

```sh
npm stage list takatime-ls
npm stage approve <id>
```

A daily workflow bumps the TakaTime binaries as soon as a new upstream release is fully published.

## 🙏 Credits

- [TakaTime](https://github.com/Rtarun3606k/TakaTime) by [@Rtarun3606k](https://github.com/Rtarun3606k), which this extension wraps
- [zed-wakatime](https://github.com/wakatime/zed-wakatime), for showing how to track time from inside Zed's sandbox

## 📄 License

[GPL-3.0](LICENSE)
