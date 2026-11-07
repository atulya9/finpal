# Expo autolinking loads FinpalSmsModule by name, and the Expo Kotlin DSL
# registers bridge methods by name. The module is small; keep it whole so a
# release build cannot drop a class or method the JS bridge calls.
# Manifest receivers, the notify service, and NotifyOpenActivity are already
# kept by AAPT.
-keep class site.finpal.sms.** { *; }
