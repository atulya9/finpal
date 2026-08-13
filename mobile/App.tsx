import { StatusBar } from 'expo-status-bar'
import { StyleSheet, Text, View } from 'react-native'

/**
 * Blank Expo shell. Tracker, SMS ingest, and calculators will be built here —
 * not as a WebView of finpal.site.
 */
export default function App() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Finpal</Text>
      <Text style={styles.subtitle}>Mobile app scaffold</Text>
      <StatusBar style="auto" />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    marginTop: 8,
    fontSize: 16,
    color: '#64748b',
  },
})
