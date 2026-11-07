import { useEffect } from 'react'
import { BackHandler, Platform } from 'react-native'
import { useIsFocused } from '@react-navigation/native'

/** Android hardware back. Ignored when this tab is not focused. Return true if consumed. */
export function useAndroidBackPress(onPress: () => boolean) {
  const focused = useIsFocused()
  useEffect(() => {
    if (Platform.OS !== 'android') return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!focused) return false
      return onPress()
    })
    return () => sub.remove()
  }, [focused, onPress])
}
