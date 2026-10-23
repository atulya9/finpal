import 'react-native-gesture-handler'
import './src/debug/install'
import './src/backup/preMigrationDevice'
import './src/backup/autoBackupDevice'
import { registerRootComponent } from 'expo'
import { AppRegistry } from 'react-native'
import App from './App'
import { setLiveNotifier } from './src/notifications/liveHook'
import { notifyLiveRegistration } from './src/notifications/live'
import { runNotificationWake } from './src/notifications/wake'

setLiveNotifier(notifyLiveRegistration)

AppRegistry.registerHeadlessTask(
  'FinpalNotify',
  () => async (data: { cadence?: string; windowAt?: number }) => {
    const cadence = typeof data?.cadence === 'string' ? data.cadence : ''
    const windowAt = typeof data?.windowAt === 'number' ? data.windowAt : undefined
    if (cadence) await runNotificationWake(cadence, windowAt)
  },
)

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App)
