export type HandoffErrorCode =
  /** Not a `.finpal-handoff` file, or its outer structure is broken. */
  | 'not-a-handoff'
  /** Over a size limit (file, decompressed data, or a list). */
  | 'too-large'
  /** Made by a newer Finpal app than this code understands. */
  | 'newer-version'
  /** The code is not six digits. */
  | 'invalid-code'
  /** Wrong code, or the file was changed or damaged. AES-GCM cannot tell these apart. */
  | 'wrong-code-or-damaged'
  /** Decrypted fine, but the data inside does not match the format. */
  | 'invalid-payload'

export const HANDOFF_ERROR_MESSAGES: Record<HandoffErrorCode, string> = {
  'not-a-handoff':
    'This is not a Finpal handoff file. Export one from the app: Customize → Send to finpal.site.',
  'too-large': 'This file is larger than Finpal handoff files can be.',
  'newer-version':
    'This file was made by a newer version of the Finpal app than this page understands. Reload the page to get the latest version, then try again.',
  'invalid-code': 'Enter the 6-digit code the app showed when it made this file.',
  'wrong-code-or-damaged':
    'That code does not open this file. Check the 6-digit code from the app, or export a new file.',
  'invalid-payload':
    'This file opened, but the data inside is not valid. Export a new file from the app.',
}

export class HandoffError extends Error {
  readonly code: HandoffErrorCode
  /** Developer detail (which field failed); never shown in the UI. */
  readonly detail: string | undefined

  constructor(code: HandoffErrorCode, detail?: string) {
    super(HANDOFF_ERROR_MESSAGES[code])
    this.name = 'HandoffError'
    this.code = code
    this.detail = detail
  }
}
