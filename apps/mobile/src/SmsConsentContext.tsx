import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Modal, StyleSheet } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { SmsDisclosureScreen } from './screens/SmsDisclosureScreen'
import { modalOrientations } from './ui/ContentColumn'
import { needsSmsDisclosure, type SmsConsentResult } from './sms/disclosure'
import { readSmsAccess, requestSmsAccess } from './sms/permissions'
import { useTheme } from './ThemeContext'

type SmsConsentApi = {
  requestSmsWithDisclosure: () => Promise<SmsConsentResult>
}

/** Past the Modal's slide-out on a slow phone. */
const MODAL_CLOSE_MS = 350

const SmsConsentContext = createContext<SmsConsentApi | null>(null)

type Waiter = {
  resolve: (result: SmsConsentResult) => void
  reject: (error: unknown) => void
}

/**
 * Disclosure before the Android SMS dialog. Works during onboarding and
 * inside the tabs because it does not use navigation. Needs ThemeProvider above it.
 */
export function SmsConsentProvider({ children }: { children: ReactNode }) {
  const { colors } = useTheme()
  const waiters = useRef<Waiter[]>([])
  /** Agree already opened the system dialog. Back must not turn that into a decline. */
  const deciding = useRef(false)
  const [visible, setVisible] = useState(false)

  const finish = useCallback((result: SmsConsentResult) => {
    const pending = waiters.current
    if (pending.length === 0) return
    waiters.current = []
    deciding.current = false
    setVisible(false)
    for (const waiter of pending) waiter.resolve(result)
  }, [])

  const fail = useCallback((error: unknown) => {
    const pending = waiters.current
    waiters.current = []
    deciding.current = false
    setVisible(false)
    for (const waiter of pending) waiter.reject(error)
  }, [])

  const onNotNow = useCallback(() => {
    if (deciding.current) return
    finish({ kind: 'declined' })
  }, [finish])

  const onAgree = useCallback(() => {
    if (deciding.current || waiters.current.length === 0) return
    deciding.current = true
    // Close the disclosure first. Asking while its Modal window still holds
    // focus can leave the system dialog unshown and the promise pending.
    setVisible(false)
    void new Promise((resolve) => setTimeout(resolve, MODAL_CLOSE_MS)).then(requestSmsAccess).then(
      (access) => {
        finish(
          access.receive && access.read ? { kind: 'granted', access } : { kind: 'denied', access },
        )
      },
      (error: unknown) => fail(error),
    )
  }, [fail, finish])

  const requestSmsWithDisclosure = useCallback(async (): Promise<SmsConsentResult> => {
    const access = await readSmsAccess()
    if (access.platform !== 'android') return { kind: 'unsupported' }
    if (!needsSmsDisclosure(access)) return { kind: 'granted', access }
    return new Promise<SmsConsentResult>((resolve, reject) => {
      waiters.current.push({ resolve, reject })
      if (waiters.current.length === 1) setVisible(true)
    })
  }, [])

  const api = useMemo(() => ({ requestSmsWithDisclosure }), [requestSmsWithDisclosure])

  return (
    <SmsConsentContext.Provider value={api}>
      {children}
      <Modal
        visible={visible}
        animationType="slide"
        supportedOrientations={modalOrientations}
        onRequestClose={onNotNow}
        statusBarTranslucent
        navigationBarTranslucent
        backdropColor={colors.background}
      >
        <SafeAreaProvider style={styles.fill}>
          <SmsDisclosureScreen onAgree={onAgree} onNotNow={onNotNow} />
        </SafeAreaProvider>
      </Modal>
    </SmsConsentContext.Provider>
  )
}

export function useSmsConsent(): SmsConsentApi {
  const ctx = useContext(SmsConsentContext)
  if (!ctx) throw new Error('useSmsConsent must be used within SmsConsentProvider')
  return ctx
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
})
