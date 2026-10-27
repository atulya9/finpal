// Expo glue for Google Drive backups. The client is created on first use, not at import.
import { fetch as expoFetch } from 'expo/fetch'
import { buildBackupFile, type PickedBackupFile } from './device'
import { createDriveClient, type DriveBackupFile, type DriveFetch } from './drive'
import { isEncrypted, readBackupHeader } from './format'
import { getDriveAccessToken, getDriveAccessTokenUnattended } from './googleAuth'

// expo/fetch accepts a Uint8Array body. The cast only satisfies BodyInit's ArrayBuffer generic.
const driveFetch: DriveFetch = (url, init) =>
  expoFetch(url, {
    method: init.method,
    headers: init.headers,
    body: init.body as BodyInit | undefined,
  })

let client: ReturnType<typeof createDriveClient> | undefined
let unattendedClient: ReturnType<typeof createDriveClient> | undefined

function getDriveClient() {
  if (!client) client = createDriveClient({ fetch: driveFetch, getToken: getDriveAccessToken })
  return client
}

/** Automatic backups: tokens come without any sign-in or consent UI. */
function getUnattendedDriveClient() {
  if (!unattendedClient)
    unattendedClient = createDriveClient({
      fetch: driveFetch,
      getToken: getDriveAccessTokenUnattended,
    })
  return unattendedClient
}

export async function backupToDrive(options: {
  passphrase?: string
  onProgress?: (fraction: number) => void
  /** Wraps only the ledger snapshot (e.g. trackDbWork), so a restore can proceed during the upload. */
  trackBuild?: <T>(fn: () => Promise<T>) => Promise<T>
  unattended?: boolean
  /** Checked after the file is built; throw to stop before anything is uploaded. */
  beforeUpload?: () => Promise<void>
}): Promise<DriveBackupFile> {
  const build = () =>
    buildBackupFile({ passphrase: options.passphrase, onProgress: options.onProgress })
  const { name, bytes } = await (options.trackBuild ? options.trackBuild(build) : build())
  try {
    await options.beforeUpload?.()
    const header = readBackupHeader(bytes)
    const drive = options.unattended ? getUnattendedDriveClient() : getDriveClient()
    const uploaded = await drive.uploadBackup({
      name,
      bytes,
      encrypted: isEncrypted(header),
      schemaVersion: header.schemaVersion,
    })
    try {
      await drive.pruneBackups()
    } catch {
      // A failed prune must not fail a backup that already uploaded.
    }
    return uploaded
  } finally {
    bytes.fill(0)
  }
}

export async function listDriveBackups(): Promise<DriveBackupFile[]> {
  return getDriveClient().listBackups()
}

export async function downloadDriveBackup(file: DriveBackupFile): Promise<PickedBackupFile> {
  const bytes = await getDriveClient().downloadBackup(file)
  return { name: file.name, bytes }
}
