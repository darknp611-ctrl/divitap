# DiviTap capture module: kept whole in minified release builds.
# The module is small; Android starts its service, receivers and activity by name from the manifest,
# Expo calls DiviTapCaptureModule through its module registry, and CaptureStore persists enum
# names (status, decision) in SQLite and reads them back with valueOf.
-keep class com.divitap.capture.** { *; }

# ML Kit text recognition (receipt scan) creates its component registrars by reflection; R8 full mode
# strips their unused no-arg constructors, and scanning then fails only in release builds.
-keep class com.google.mlkit.**.*Registrar { public <init>(); }
