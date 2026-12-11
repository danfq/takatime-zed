import { spawn } from "node:child_process"
import { binPath, downloadBinary, missingBinaries } from "@/lib/internal/binaries"

/**
 * one `taka-upload` run
 */
export type Upload = {
  uri: string
  file: string
  project: string
  duration: number
  editor: string
}

/**
 * the pinned `taka-upload`, downloaded to the shared bin dir like the language server does
 *
 * @throws on unsupported platforms or failed downloads
 * @returns {Promise<string>} binary path
 */
export async function takaUpload(): Promise<string> {
  if (missingBinaries().includes("taka-upload")) await downloadBinary("taka-upload")

  return binPath("taka-upload")
}

/**
 * run `taka-upload` once, like the language server does
 *
 * @param binary binary path
 * @param home home directory, holding its offline queue and debug log
 * @param upload arguments
 *
 * @returns {Promise<number>} exit code
 */
export function runUpload(binary: string, home: string, upload: Upload): Promise<number> {
  const args = [
    "-file",
    upload.file,
    "-project",
    upload.project,
    "-uri",
    upload.uri,
    "-duration",
    String(upload.duration),
    "-editor",
    upload.editor,
  ]

  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, {
      env: { ...process.env, HOME: home, USERPROFILE: home },
      stdio: "ignore",
    })

    child.on("error", reject)
    child.on("exit", (code) => resolve(code ?? 1))
  })
}
