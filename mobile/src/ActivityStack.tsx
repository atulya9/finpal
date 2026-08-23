import { createNativeStackNavigator } from '@react-navigation/native-stack'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { ActivityScreen } from './screens/ActivityScreen'
import { HistoryScreen } from './screens/HistoryScreen'
import { TransactionEditorScreen } from './screens/TransactionEditorScreen'
import type { ActivityStackParamList } from './navigation'

const Stack = createNativeStackNavigator<ActivityStackParamList>()

const screenOptions = {
  headerShown: false,
  animation: 'slide_from_right' as const,
  gestureEnabled: true,
}

export function ActivityStack({ refreshKey }: { refreshKey: number }) {
  return (
    <Stack.Navigator screenOptions={screenOptions}>
      <Stack.Screen name="ActivityHome">
        {() => <ActivityScreen refreshKey={refreshKey} />}
      </Stack.Screen>
      <Stack.Screen name="History">
        {({ navigation }) => (
          <HistoryScreen onBack={() => navigation.goBack()} />
        )}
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
