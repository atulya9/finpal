const { getSentryExpoConfig } = require('@sentry/react-native/metro')

// Debug ids. The release Gradle build uploads source maps when SENTRY_AUTH_TOKEN is set.
module.exports = getSentryExpoConfig(__dirname, {
  includeWebReplay: false,
})
