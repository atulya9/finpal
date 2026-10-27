import { BackupError } from './format'

const SQLITE_MAGIC = 'SQLite format 3\0'

/** In-memory SQLite databases cannot open a serialized image marked as WAL. */
export function toRollbackJournalImage(bytes: Uint8Array): Uint8Array {
  if (
    bytes.length < 20 ||
    !Array.from(SQLITE_MAGIC).every((char, index) => bytes[index] === char.charCodeAt(0))
  ) {
    throw new BackupError('wrong-passphrase-or-corrupt', 'The backup database is damaged.')
  }
  const image = new Uint8Array(bytes)
  if (image[18] === 2) image[18] = 1
  if (image[19] === 2) image[19] = 1
  return image
}
