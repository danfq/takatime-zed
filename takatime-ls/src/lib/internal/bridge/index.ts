import { Gateway } from "@/lib/internal/bridge/gateway"
import { TIMEOUT, httpForward, ingestUrl, type Target } from "@/lib/internal/bridge/forward"

/**
 * runs the gateway while TAKAWEB_URL and TAKAWEB_TOKEN are set, so taka-upload sends logs to takaweb
 */

/**
 * what the startup check found
 */
export type BridgeCheck = "ok" | "unauthorized" | "disabled" | "unreachable"

/**
 * what the bridge reports back
 */
export type BridgeEvents = {
  // details for the log
  log: (message: string) => void
  // takaweb refused the token on an upload
  refused: () => void
}

// running gateway and what it was started for
let current: { gateway: Gateway; target: Target; uri: string } | null = null

/**
 * start the gateway, or keep the running one when nothing changed
 *
 * @param target takaweb address and device token
 * @param events where problems go
 *
 * @throws when the address is invalid or the gateway cannot listen
 * @returns {Promise<string>} connection string for taka-upload
 */
export async function startBridge(target: Target, events: BridgeEvents): Promise<string> {
  if (current && current.target.url === target.url && current.target.token === target.token)
    return current.uri

  await stopBridge()

  const forward = httpForward(target)
  const gateway = new Gateway({
    log: events.log,
    forward: async (documents) => {
      const result = await forward(documents)
      if (!result.ok && result.code === "Unauthorized") events.refused()

      return result
    },
  })

  const port = await gateway.listen()
  const uri = `mongodb://127.0.0.1:${port}/?directConnection=true`
  current = { gateway, target, uri }

  return uri
}

/**
 * stop the gateway, e.g. once the config points at mongo again
 *
 * @returns {Promise<void>} resolves once closed
 */
export async function stopBridge(): Promise<void> {
  const running = current
  current = null

  await running?.gateway.close()
}

/**
 * check that takaweb takes logs from this device, with an empty upload that checks the token too
 *
 * @param target takaweb address and device token
 *
 * @returns {Promise<BridgeCheck>} result
 */
export async function checkBridge(target: Target): Promise<BridgeCheck> {
  try {
    const response = await fetch(ingestUrl(target.url), {
      method: "POST",
      headers: { authorization: `Bearer ${target.token}`, "content-type": "application/json" },
      body: JSON.stringify({ logs: [] }),
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT),
    })

    await response.body?.cancel().catch(() => {})

    if (response.ok) return "ok"
    if (response.status === 401 || response.status === 403) return "unauthorized"
    if (response.status === 503) return "disabled"

    return "unreachable"
  } catch {
    return "unreachable"
  }
}
