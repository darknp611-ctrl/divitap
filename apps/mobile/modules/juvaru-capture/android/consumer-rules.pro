# Juvaru capture module: kept whole in minified release builds.
# The module is small; Android starts its service, receivers and activity by name from the manifest,
# Expo calls JuvaruCaptureModule through its module registry, and CaptureStore persists enum
# names (status, decision) in SQLite and reads them back with valueOf.
-keep class com.juvaru.capture.** { *; }
-keepclassmembers enum com.juvaru.capture.** { *; }
