import { useCallback, useState } from 'react'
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
import { MonthDetailScreen } from './screens/MonthDetailScreen'
import { RecurringEditorScreen } from './screens/RecurringEditorScreen'
import { RecurringScreen } from './screens/RecurringScreen'
import { RecurringSeriesScreen } from './screens/RecurringSeriesScreen'
import { TransactionEditorScreen } from './screens/TransactionEditorScreen'
import type { ActivityReturnTrip, ActivityStackParamList } from './navigation'
import { sceneLayout } from './ui/ContentColumn'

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

/**
 * Pop History, a month, or month detail back to Activity.
 * Targets the nested stack and pops to its first route, the root.
 */
export function popActivityStackToHome(navigation: NavigationContainerRef<ParamListBase>) {
  if (!navigation.isReady()) return
  const root = navigation.getRootState()
  if (!root) return
  const activity = root.routes.find((route) => route.name === 'Activity')
  const nested = activity?.state as NavigationState | undefined
  if (!nested || nested.type !== 'stack' || (nested.index ?? 0) === 0) return
  navigation.dispatch({
    ...StackActions.popToTop(),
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
  const [editorRefresh, setEditorRefresh] = useState(0)
  const onEditorChanged = useCallback(() => setEditorRefresh((key) => key + 1), [])
  return (
    <Stack.Navigator screenOptions={screenOptions} screenLayout={sceneLayout}>
      <Stack.Screen name="ActivityHome">
        {({ route }) => (
          <ActivityScreen
            refreshKey={refreshKey + editorRefresh}
            resetKey={resetKey}
            month={route.params?.month}
            facet={route.params?.facet}
            returnTo={route.params?.returnTo}
            series={route.params?.series}
            review={route.params?.review}
            list={route.params?.list}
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
              refreshKey={refreshKey + editorRefresh}
              backLabel={previous === 'History' ? year : 'Activity'}
              onBack={() => popBack(navigation)}
              onOpenActivity={(month) => {
                navigation.popToTop()
                navigation.navigate('ActivityHome', { month })
              }}
              onOpenFacet={(month, facet) => navigation.push('MonthDetail', { month, facet })}
            />
          )
        }}
      </Stack.Screen>
      <Stack.Screen
        name="MonthDetail"
        options={({ route }) => (route.params.returning ? { animation: 'fade' } : {})}
      >
        {({ navigation, route }) => (
          <MonthDetailScreen
            month={route.params.month}
            facet={route.params.facet}
            refreshKey={refreshKey + editorRefresh}
            onBack={() => popBack(navigation)}
            onOpenInActivity={(label) => {
              const state = navigation.getState()
              // Everything above Activity up to this screen: History, the month, this drill-down.
              const routes: ActivityReturnTrip['routes'] = []
              for (const r of state.routes.slice(1, state.index + 1)) {
                if (r.name === 'History' || r.name === 'HistoryMonth' || r.name === 'MonthDetail') {
                  routes.push({
                    name: r.name,
                    params: r.params,
                  } as ActivityReturnTrip['routes'][number])
                }
              }
              navigation.popToTop()
              navigation.navigate('ActivityHome', {
                month: route.params.month,
                facet: route.params.facet,
                returnTo: { label, routes },
              })
            }}
            onOpenTransaction={(transaction) =>
              navigation.navigate('TransactionEditor', { transaction })
            }
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="Recurring">
        {({ navigation, route }) => (
          <RecurringScreen
            month={route.params?.month}
            backLabel="Activity"
            refreshKey={refreshKey + editorRefresh}
            onBack={() => popBack(navigation)}
            onOpenSeries={(seriesId) => navigation.push('RecurringSeries', { seriesId })}
            onCreate={() => navigation.push('RecurringEditor', { kind: 'create' })}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="RecurringSeries">
        {({ navigation, route }) => (
          <RecurringSeriesScreen
            seriesId={route.params.seriesId}
            refreshKey={refreshKey + editorRefresh}
            backLabel={
              navigation.getState().routes.some((r: { name: string }) => r.name === 'Recurring')
                ? 'Recurring'
                : 'Activity'
            }
            onBack={() => popBack(navigation)}
            onEdit={() =>
              navigation.push('RecurringEditor', { kind: 'edit', seriesId: route.params.seriesId })
            }
            onOpenTransaction={(transaction) =>
              navigation.navigate('TransactionEditor', { transaction })
            }
            onOpenInActivity={(series) => {
              const state = navigation.getState()
              // The bill and the Recurring list under it come back with the way back.
              const routes: ActivityReturnTrip['routes'] = []
              for (const r of state.routes.slice(1, state.index + 1)) {
                if (r.name === 'Recurring' || r.name === 'RecurringSeries') {
                  routes.push({
                    name: r.name,
                    params: r.params,
                  } as ActivityReturnTrip['routes'][number])
                }
              }
              navigation.popToTop()
              navigation.navigate('ActivityHome', {
                series: { id: series.id, name: series.name },
                returnTo: { label: series.name, routes },
              })
            }}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="RecurringEditor">
        {({ navigation, route }) => (
          <RecurringEditorScreen
            mode={route.params}
            onBack={() => popBack(navigation)}
            onSaved={(seriesId) =>
              route.params.kind === 'edit'
                ? navigation.goBack()
                : navigation.replace('RecurringSeries', { seriesId })
            }
          />
        )}
      </Stack.Screen>
      {/* One editor per transaction: opening another never swaps params under a live editor. */}
      <Stack.Screen name="TransactionEditor" getId={({ params }) => params.transaction.id}>
        {({ navigation, route }) => (
          <TransactionEditorRoute
            navigation={navigation}
            route={route}
            onChanged={onEditorChanged}
          />
        )}
      </Stack.Screen>
    </Stack.Navigator>
  )
}

function TransactionEditorRoute({
  navigation,
  route,
  onChanged,
}: NativeStackScreenProps<ActivityStackParamList, 'TransactionEditor'> & {
  onChanged: () => void
}) {
  return (
    <TransactionEditorScreen
      transaction={route.params.transaction}
      onBack={() => navigation.goBack()}
      onChanged={onChanged}
    />
  )
}
