import fs from "node:fs"
import type { Connection } from "vscode-languageserver/node"
import {
  BINARY_VERSION,
  CONFIG_PATH,
  compareVersions,
  isValidMongoUri,
  readConfig,
  restrictConfig,
  writeConfig,
  type TakaConfig,
} from "@/lib/config"
import { downloadBinary, missingBinaries } from "@/lib/internal/binaries"
import { checkBridge, startBridge, stopBridge } from "@/lib/internal/bridge"
import { ingestUrl, type Target } from "@/lib/internal/bridge/forward"

// retry delay for failed installs
const RETRY_MS = 5 * 60_000

/**
 * current session state, read by the heartbeat manager
 */
export const session = { uri: "", ready: false }

/**
 * where logs go, takaweb through the bridge or mongo directly
 */
type Destination = { kind: "takaweb"; target: Target } | { kind: "mongo"; uri: string }

// in-flight setup, shared by concurrent callers
let running: Promise<void> | null = null

// install error already shown or not
let notified = false

// token takaweb refused last, so the same refusal is only shown once
let refusedToken: string | null = null

// pending installation retry
let retry: NodeJS.Timeout | undefined

/**
 * error message from an unknown thrown value
 *
 * @param error thrown value
 *
 * @returns {string} message
 */
const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/**
 * a trimmed config string, empty when unset or not a string
 *
 * @param value config value
 *
 * @returns {string} text
 */
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "")

/**
 * tells the user takaweb refused their token, once per token
 *
 * @param connection lsp connection
 * @param token refused token
 */
const notifyRefused = (connection: Connection, token: string) => {
  if (refusedToken === token) return
  refusedToken = token

  connection.window.showErrorMessage(
    `TakaWeb refused TAKAWEB_TOKEN in ${CONFIG_PATH}. Create a new one on the server with "takaweb token create", logs are kept until then.`
  )
}

/**
 * works out where logs go, warning about incomplete or invalid settings
 *
 * @param connection lsp connection
 * @param config config
 *
 * @returns {Destination | null} destination, null when tracking cannot start
 */
const destination = (connection: Connection, config: TakaConfig): Destination | null => {
  const url = text(config.TAKAWEB_URL)
  const token = text(config.TAKAWEB_TOKEN)

  // takaweb, as soon as either is set, so a half done setup never quietly falls back to mongo
  if (url || token) {
    if (!url || !token) {
      connection.window.showWarningMessage(
        `Set both TAKAWEB_URL and TAKAWEB_TOKEN in ${CONFIG_PATH} to log to TakaWeb.`
      )
      return null
    }

    try {
      ingestUrl(url)
    } catch {
      connection.window.showErrorMessage(`TAKAWEB_URL in ${CONFIG_PATH} has to be an https:// address.`)
      return null
    }

    // it holds a token now, so keep others out
    if (restrictConfig()) connection.console.info(`restricted ${CONFIG_PATH} to your user, it holds a token`)

    return { kind: "takaweb", target: { url, token } }
  }

  // mongo directly
  const uri = text(config.MONGO_URI)
  if (!uri) {
    connection.window.showWarningMessage(
      `Set TAKAWEB_URL and TAKAWEB_TOKEN, or MONGO_URI, in ${CONFIG_PATH} to start tracking.`
    )
    return null
  }
  if (!isValidMongoUri(uri)) {
    connection.window.showErrorMessage(
      `MONGO_URI in ${CONFIG_PATH} is not a valid MongoDB connection string.`
    )
    return null
  }

  return { kind: "mongo", uri }
}

/**
 * checks takaweb takes logs from this device, telling the user when it does not
 *
 * @param connection lsp connection
 * @param target takaweb address and token
 */
const reportBridge = async (connection: Connection, target: Target) => {
  switch (await checkBridge(target)) {
    case "ok":
      connection.console.info(`connected to TakaWeb at ${target.url}`)
      break
    case "unauthorized":
      notifyRefused(connection, target.token)
      break
    case "disabled":
      connection.window.showWarningMessage(
        `TakaWeb at ${target.url} isn't taking logs right now. Turn on its bridge, or try again later, logs are kept until then.`
      )
      break
    case "unreachable":
      // offline is normal, taka-upload keeps logs until takaweb is back
      connection.console.warn(`TakaWeb at ${target.url} is unreachable, logs are kept until it is back`)
      break
  }
}

/**
 * loads config and installs missing binaries, marking the session ready on success
 *
 * @param connection lsp connection
 */
const setup = async (connection: Connection) => {
  // clear status & retry state
  session.ready = false
  clearTimeout(retry)

  // load config
  let config: TakaConfig
  try {
    config = readConfig()
  } catch (error) {
    connection.window.showErrorMessage(`Couldn't read ${CONFIG_PATH} (${errorMessage(error)})`)
    return
  }

  // bump version so other plugins see the binary in use
  if (compareVersions(config.VERSION, BINARY_VERSION) < 0) writeConfig({ ...config, VERSION: BINARY_VERSION })

  // where logs go
  const route = destination(connection, config)
  if (!route) {
    await stopBridge()
    return
  }

  // install missing binaries
  const missing = missingBinaries()
  if (missing.length) {
    const progress = await connection.window.createWorkDoneProgress()
    progress.begin(`Installing TakaTime ${BINARY_VERSION}`)

    try {
      for (const [index, name] of missing.entries()) {
        progress.report((index / missing.length) * 100, name)
        await downloadBinary(name)
      }
    } catch (error) {
      // show once, retry quietly
      if (!notified) {
        connection.window.showErrorMessage(
          `Couldn't install binaries (${errorMessage(error)}). Retrying in the background.`
        )

        notified = true
      }

      connection.console.error(`installation failed: ${errorMessage(error)}`)
      retry = setTimeout(() => void ensureReady(connection), RETRY_MS).unref()
      return
    } finally {
      progress.done()
    }
  }

  // mongo directly, no gateway needed
  if (route.kind === "mongo") {
    await stopBridge()

    session.uri = route.uri
    session.ready = true
    connection.console.info(`takatime active (${BINARY_VERSION})`)
    return
  }

  // takaweb, taka-upload talks to the local gateway instead
  try {
    session.uri = await startBridge(route.target, {
      log: (message) => connection.console.warn(message),
      refused: () => notifyRefused(connection, route.target.token),
    })
  } catch (error) {
    connection.window.showErrorMessage(`Couldn't start the TakaWeb bridge (${errorMessage(error)}).`)
    return
  }

  session.ready = true
  connection.console.info(`takatime active (${BINARY_VERSION}), logging to TakaWeb at ${route.target.url}`)

  // checked in the background, tracking already works offline
  void reportBridge(connection, route.target)
}

/**
 * verifies if a provided connection is ready for payloads
 *
 * @param connection connection to verify
 */
export const ensureReady = (connection: Connection): Promise<void> => {
  running ??= setup(connection).finally(() => (running = null))
  return running
}

/**
 * re-runs setup whenever the config file changes
 *
 * @param connection lsp connection
 */
export const watchConfig = (connection: Connection) => {
  fs.watchFile(CONFIG_PATH, { interval: 5000, persistent: false }, () => void ensureReady(connection))
}
