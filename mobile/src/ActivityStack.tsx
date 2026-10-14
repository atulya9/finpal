import {
  StackActions,
  type NavigationContainerRef,
  type NavigationState,
  type ParamListBase,
} from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { ActivityScreen } from './screens/ActivityScreen'
import { HistoryMonthScreen } from './screens/HistoryMonthScreen'
import { HistoryScreen } from './screens/HistoryScreen'
import { TransactionEditorScreen } from './screens/TransactionEditorScreen'
import type { ActivityStackParamList } from './navigation'

const Stack = createNativeStackNavigator<ActivityStackParamList>()

// Forward navigation pushes. Back pops the screen underneath (`goBack`),
// which is the same move as the swipe-back gesture. `popTo` a route that
// is not on the stack inserts it, so Activity → month → back used to open
// the year with a forward-style transition.
const screenOptions = {
  headerShown: false,
  animation: 'slide_from_right' as const,
  gestureEnabled: true,
}

/** Pop History and month detail so Activity shows its home screen again. */
export function popActivityStackToHome(
  navigation: NavigationContainerRef<ParamListBase>,
) {
  if (!navigation.isReady()) return
  const root = navigation.getRootState()
  if (!root) return
  const activity = root.routes.find((route) => route.name === 'Activity')
  const nested = activity?.state as NavigationState | undefined
  if (!nested || nested.type !== 'stack' || (nested.index ?? 0) === 0) return
  navigation.dispatch({
    ...StackActions.popTo('ActivityHome'),
    target: nested.key,
  })
}

function popBack(navigation: {
  canGoBack: () => boolean
  goBack: () => void
  popTo: (name: 'ActivityHome') => void
}) {
  if (navigation.canGoBack()) navigation.goBack()
  else navigation.popTo('ActivityHome')
}

export function ActivityStack({
  refreshKey,
  resetKey,
}: {
  refreshKey: number
  /** Bumped when Activity should show the current month again. */
  resetKey: number
}) {
  return (
    <Stack.Navigator screenOptions={screenOptions}>
      <Stack.Screen name="ActivityHome">
        {({ navigation, route }) => (
          <ActivityScreen
            refreshKey={refreshKey}
            resetKey={resetKey}
            month={route.params?.month}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="History">
        {({ navigation, route }) => (
          <HistoryScreen
            year={route.params?.year}
            onBack={() => popBack(navigation)}
            onOpenMonth={(month) => navigation.push('HistoryMonth', { month })}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="HistoryMonth">
        {({ navigation, route }) => {
          const state = navigation.getState()
          const previous = state.routes[state.index - 1]?.name
          const year = route.params.month.slice(0, 4)
          return (
            <HistoryMonthScreen
              month={route.params.month}
              backLabel={previous === 'History' ? year : 'Activity'}
              onBack={() => popBack(navigation)}
              onOpenActivity={(month) =>
                navigation.popTo('ActivityHome', { month })
              }
            />
          )
        }}
      </Stack.Screen>
      <Stack.Screen name="TransactionEditor">
        {({ navigation, route }) => (
          <TransactionEditorRoute
            navigation={navigation}
            route={route}
          />
        )}
      </Stack.Screen>
    </Stack.Navigator>
  )
}

function TransactionEditorRoute({
  navigation,
  route,
}: NativeStackScreenProps<ActivityStackParamList, 'TransactionEditor'>) {
  return (
    <TransactionEditorScreen
      transaction={route.params.transaction}
      onBack={() => navigation.goBack()}
      onSaved={() => navigation.goBack()}
    />
  )
}
