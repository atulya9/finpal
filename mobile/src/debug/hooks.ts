type Handler = (error: unknown, isFatal?: boolean) => void

export type ErrorUtilsLike = {
  getGlobalHandler: () => Handler
  setGlobalHandler: (handler: Handler) => void
}

export type ExceptionsManagerLike = {
  handleException: (error: unknown, isFatal: boolean) => void
}

/** Record, then call the previous reporter. A failure while recording still reports. */
export function wrapHandleException(
  manager: ExceptionsManagerLike,
  onException: (error: unknown, isFatal: boolean) => void,
): () => void {
  const original = manager.handleException.bind(manager)
  let inside = false
  manager.handleException = (error: unknown, isFatal: boolean) => {
    if (!inside) {
      inside = true
      try {
        onException(error, Boolean(isFatal))
      } catch {
        // Recording must not replace the real reporter.
      } finally {
        inside = false
      }
    }
    original(error, isFatal)
  }
  return () => {
    manager.handleException = original
  }
}

export function wrapErrorUtils(
  utils: ErrorUtilsLike,
  onException: (error: unknown, isFatal: boolean) => void,
): () => void {
  const previous = utils.getGlobalHandler()
  utils.setGlobalHandler((error, isFatal) => {
    try {
      onException(error, Boolean(isFatal))
    } catch {
      // Recording must not replace the real reporter.
    }
    previous?.(error, isFatal)
  })
  return () => {
    utils.setGlobalHandler(previous)
  }
}
