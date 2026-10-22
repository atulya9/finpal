import { File, Paths } from 'expo-file-system'
import { emptyDebugLog, parseDebugLogFile, type DebugLogFile } from './log'

const FILE_NAME = 'debug-log.json'
/** A damaged or unexpected file is dropped rather than parsed whole. */
const MAX_FILE_BYTES = 512 * 1024

function logFile(): File {
  return new File(Paths.document, FILE_NAME)
}

export function readDebugLogFile(): DebugLogFile {
  try {
    const file = logFile()
    if (!file.exists) return emptyDebugLog()
    const size = file.info().size
    if (size != null && size > MAX_FILE_BYTES) {
      file.delete()
      return emptyDebugLog()
    }
    return parseDebugLogFile(file.textSync())
  } catch {
    return emptyDebugLog()
  }
}

export function writeDebugLogFile(contents: DebugLogFile): void {
  const file = logFile()
  if (!file.exists) file.create()
  file.write(JSON.stringify(contents))
}

export function deleteDebugLogFile(): void {
  const file = logFile()
  if (file.exists) file.delete()
}
