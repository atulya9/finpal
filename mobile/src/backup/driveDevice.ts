// Expo glue for Google Drive backups. The client is created on first use, not at import.
import { fetch as expoFetch } from 'expo/fetch'
import { buildBackupFile, type PickedBackupFile } from './device'
import { createDriveClient, type DriveBackupFile, type DriveFetch } from './drive'
import { isEncrypted, readBackupHeader } from './format'
import { getDriveAccessToken } from './googleAuth'

// expo/fetch accepts a Uint8Array body. The cast only satisfies BodyInit's ArrayBuffer generic.
const driveFetch: DriveFetch = (url, init) => expoFetch(url, {
  method: init.method,
  headers: init.headers,
  body: init.body as BodyInit | undefined,
})

let client: ReturnType<typeof createDriveClient> | undefined

function getDriveClient() {
  if (!client) client = createDriveClient({ fetch: driveFetch, getToken: getDriveAccessToken })
  return client
}

export async function backupToDrive(options: {
  passphrase?: string
  onProgress?: (fraction: number) => void
}): Promise<DriveBackupFile> {
  const { name, bytes } = await buildBackupFile(options)
  try {
    const header = readBackupHeader(bytes)
    const drive = getDriveClient()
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
