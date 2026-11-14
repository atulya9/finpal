import { LayoutAnimation, Platform } from 'react-native'

/**
 * Animates the next layout change on iOS. On Android it does nothing: under the
 * new renderer a delete animation keeps the removed view attached, and a view
 * mounted in that window crashes with "The specified child already has a parent"
 * (FINPAL-4).
 */
export function animateLayout(duration = 250): void {
  if (Platform.OS === 'android') return
  LayoutAnimation.configureNext({
    duration,
    create: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
    update: { type: LayoutAnimation.Types.easeInEaseOut },
    delete: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
  })
}
