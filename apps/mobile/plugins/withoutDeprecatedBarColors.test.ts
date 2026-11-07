import { describe, expect, it } from 'vitest'
import { stripDeprecatedBarColors } from './withoutDeprecatedBarColors'

type Item = { _?: string; $: { name: string } }
type Style = { $: { name: string; parent?: string }; item?: Item[] }
type Resources = { resources: { style?: Style[] } }

const item = (name: string, value = '#1C2430'): Item => ({ _: value, $: { name } })

function itemNames(xml: Resources, styleName: string) {
  return xml.resources.style
    ?.find((style) => style.$.name === styleName)
    ?.item?.map((entry) => entry.$.name)
}

describe('withoutDeprecatedBarColors', () => {
  it('removes the deprecated bar colors from every style', () => {
    const result = stripDeprecatedBarColors({
      resources: {
        style: [
          {
            $: { name: 'AppTheme', parent: 'Theme.AppCompat.DayNight.NoActionBar' },
            item: [
              item('android:statusBarColor', '@android:color/transparent'),
              item('android:navigationBarColor', '@android:color/transparent'),
              item('android:navigationBarDividerColor'),
            ],
          },
          {
            $: { name: 'Theme.App.SplashScreen', parent: 'Theme.SplashScreen' },
            item: [item('android:navigationBarColor', '@android:color/transparent')],
          },
        ],
      },
    })
    expect(itemNames(result, 'AppTheme')).toEqual([])
    expect(itemNames(result, 'Theme.App.SplashScreen')).toEqual([])
  })

  it('keeps unrelated items such as windowBackground and colorPrimary', () => {
    const result = stripDeprecatedBarColors({
      resources: {
        style: [
          {
            $: { name: 'AppTheme', parent: 'Theme.AppCompat.DayNight.NoActionBar' },
            item: [
              item('android:statusBarColor', '@android:color/transparent'),
              item('android:windowBackground', '@drawable/splashscreen_background'),
              item('colorPrimary'),
            ],
          },
        ],
      },
    })
    expect(itemNames(result, 'AppTheme')).toEqual(['android:windowBackground', 'colorPrimary'])
  })

  it('handles styles without items and an empty resources object', () => {
    const bare = { resources: { style: [{ $: { name: 'Bare' } }] } }
    expect(() => stripDeprecatedBarColors(bare)).not.toThrow()
    expect(bare).toEqual({ resources: { style: [{ $: { name: 'Bare' } }] } })
    expect(stripDeprecatedBarColors({ resources: {} })).toEqual({ resources: {} })
  })
})
