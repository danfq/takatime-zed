import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs"
import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { BSON, type Document } from "bson"
import { MongoClient } from "mongodb"
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test"
import type { Connection } from "vscode-languageserver/node"

/**
 * setup reads and writes ~/.takatime.json, and bun only reads HOME once at startup,
 * so these tests re-run themselves in a process with a home of its own and never touch the real one
 */
const home = process.env.TAKATIME_TEST_HOME

if (!home) {
  test("setup, in a process with a home of its own", () => {
    const isolated = mkdtempSync(join(tmpdir(), "takatime-setup-"))

    try {
      const child = spawnSync(process.execPath, ["test", import.meta.path], {
        env: { ...process.env, HOME: isolated, USERPROFILE: isolated, TAKATIME_TEST_HOME: isolated },
        encoding: "utf8",
      })

      if (child.status !== 0) throw new Error(`${child.stdout}\n${child.stderr}`)
    } finally {
      rmSync(isolated, { recursive: true, force: true })
    }
  }, 60_000)
} else {
  await run(home)
}

/**
 * the actual tests, only ever run inside the isolated process
 *
 * @param home isolated home
 */
async function run(home: string) {
  const { BINARY_VERSION, CONFIG_PATH } = await import("@/lib/config")

  // a config path anywhere else would be the real one, never write to that
  if (!CONFIG_PATH.startsWith(home)) throw new Error(`refusing to touch ${CONFIG_PATH}`)

  const { ensureReady, session } = await import("@/lib/internal/setup")

  const TOKEN = "takaweb_right"

  /**
   * logs a fake takaweb received
   */
  let received: Document[] = []
  let takaweb: Server
  let url = ""

  beforeAll(async () => {
    // binaries in place, so setup never downloads them
    mkdirSync(join(home, ".takatime", "bin"), { recursive: true })
    for (const name of ["taka-upload", "taka-dashboard"]) {
      writeFileSync(join(home, ".takatime", "bin", `${name}-${BINARY_VERSION}`), "")
    }

    // a fake takaweb that knows one token
    takaweb = createServer((request, response) => {
      let body = ""
      request.on("data", (chunk) => (body += chunk))
      request.on("end", () => {
        if (request.headers.authorization !== `Bearer ${TOKEN}`) {
          response.writeHead(401).end()
          return
        }

        const { logs } = BSON.EJSON.parse(body, { relaxed: true }) as { logs: Document[] }
        received.push(...logs)
        response.writeHead(200, { "content-type": "application/json" })
        response.end(JSON.stringify({ stored: logs.length, duplicates: 0, rejected: 0 }))
      })
    })

    await new Promise<void>((resolve) => takaweb.listen(0, "127.0.0.1", resolve))
    url = `http://127.0.0.1:${(takaweb.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    // back to no destination, which stops the gateway
    configure({})
    await ensureReady(connection)

    // the home is removed by the process that made it
    takaweb.close()
  })

  /**
   * a language server connection that records what the user would see
   */
  const shown = {
    warnings: mock((_: string) => {}),
    errors: mock((_: string) => {}),
    infos: mock((_: string) => {}),
  }

  const connection = {
    window: {
      showWarningMessage: shown.warnings,
      showErrorMessage: shown.errors,
      createWorkDoneProgress: async () => ({ begin() {}, report() {}, done() {} }),
    },
    console: { info: shown.infos, warn: () => {}, error: () => {} },
  } as unknown as Connection

  beforeEach(() => {
    received = []
    for (const fn of Object.values(shown)) fn.mockClear()
  })

  /**
   * write the config, readable by others like a freshly created file
   *
   * @param config keys to set
   */
  function configure(config: Record<string, string>) {
    writeFileSync(CONFIG_PATH, JSON.stringify({ MONGO_URI: "", VERSION: BINARY_VERSION, ...config }), {
      mode: 0o644,
    })
  }

  /**
   * wait for the background check to report back
   */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 100))

  /**
   * insert a log through the session's connection string, like taka-upload does
   *
   * @returns {Promise<void>} resolves once acknowledged
   */
  async function upload(): Promise<void> {
    const client = new MongoClient(session.uri, { serverSelectionTimeoutMS: 2000 })

    try {
      await client
        .db("takatime")
        .collection("logs")
        .insertOne({ name: "/a.ts", project: "p", timestamp: new Date(), duration: 30 })
    } finally {
      await client.close()
    }
  }

  describe("setup with takaweb", () => {
    test("starts the gateway and sends uploads to takaweb", async () => {
      configure({ TAKAWEB_URL: url, TAKAWEB_TOKEN: TOKEN })
      await ensureReady(connection)
      await settle()

      expect(session.ready).toBe(true)
      expect(session.uri).toMatch(/^mongodb:\/\/127\.0\.0\.1:\d+\/\?directConnection=true$/)
      expect(shown.infos.mock.calls.flat().join("\n")).toContain(`connected to TakaWeb at ${url}`)

      await upload()
      expect(received).toMatchObject([{ name: "/a.ts", project: "p", duration: 30 }])
    })

    test("keeps the config to its owner once it holds a token", async () => {
      configure({ TAKAWEB_URL: url, TAKAWEB_TOKEN: TOKEN })
      await ensureReady(connection)

      expect(statSync(CONFIG_PATH).mode & 0o777).toBe(0o600)
    })

    test("keeps the running gateway while nothing changes", async () => {
      configure({ TAKAWEB_URL: url, TAKAWEB_TOKEN: TOKEN })
      await ensureReady(connection)
      const before = session.uri

      await ensureReady(connection)
      expect(session.uri).toBe(before)
    })

    test("says once when takaweb refuses the token, however often it does", async () => {
      configure({ TAKAWEB_URL: url, TAKAWEB_TOKEN: "takaweb_wrong" })
      await ensureReady(connection)
      await settle()

      // the startup check, then an upload, both refused
      await expect(upload()).rejects.toThrow("takaweb refused the device token")
      expect(shown.errors).toHaveBeenCalledTimes(1)
      expect(shown.errors.mock.calls[0]![0]).toContain("TakaWeb refused TAKAWEB_TOKEN")
    })

    test("asks for both settings, and https away from localhost", async () => {
      configure({ TAKAWEB_URL: url })
      await ensureReady(connection)
      expect(session.ready).toBe(false)
      expect(shown.warnings.mock.calls[0]![0]).toContain("Set both TAKAWEB_URL and TAKAWEB_TOKEN")

      configure({ TAKAWEB_URL: "http://taka.example.com", TAKAWEB_TOKEN: TOKEN })
      await ensureReady(connection)
      expect(session.ready).toBe(false)
      expect(shown.errors.mock.calls[0]![0]).toContain("has to be an https:// address")
    })

    test("goes back to mongo once takaweb is no longer set, stopping the gateway", async () => {
      configure({ TAKAWEB_URL: url, TAKAWEB_TOKEN: TOKEN })
      await ensureReady(connection)
      const gateway = session.uri

      configure({ MONGO_URI: "mongodb://localhost:27017" })
      await ensureReady(connection)

      expect(session).toEqual({ uri: "mongodb://localhost:27017", ready: true })

      const client = new MongoClient(gateway, { serverSelectionTimeoutMS: 300 })
      await expect(client.connect()).rejects.toThrow()
      await client.close()
    })
  })
}
