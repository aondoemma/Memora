# Memora Android Auto-Save (Kotlin Wrapper)

This folder gives you the exact Kotlin files to build a full-screen Android APK (`com.aondoaver.memora`) that:
- Removes the Chrome URL bar completely (uses a full-screen `WebView` instead of Chrome Custom Tabs).
- Automatically watches **Screenshots**, **Downloads**, and **WhatsApp Images** via Android `MediaStore`.
- Sends every new image straight into Memora's built-in `window.memoraImportMedia(...)` bridge (which saves it, prevents duplicates, and tags it with AI).

## Setup Steps (Android Studio)
1. Create a new **Empty Views Activity** project in Android Studio using:
   - **Package name:** `com.aondoaver.memora`
   - **Language:** Kotlin
   - **Minimum SDK:** API 24 (Android 7.0)
2. Add the permissions from `AndroidManifest-permissions.xml` inside `<manifest>` in `app/src/main/AndroidManifest.xml`.
3. Replace `MainActivity.kt` with the `MainActivity.kt` file in this folder.
4. Click **Build → Generate Signed Bundle / APK** and install the APK on your phone.
5. Open Memora, sign in, and allow **Photos and videos** permission when prompted. Every new screenshot, download, or WhatsApp image saved after that will auto-import into Memora.

## Important Notes
- **Google Sign-In inside WebView:** Google blocks OAuth popups inside plain Android `WebView` (`disallowed_useragent`). Inside this Kotlin WebView APK, sign in using **Email & Password** in Memora. (If you want Google Sign-In too, keep your TWA APK for sign-in or add Android Credential Manager in Kotlin.)
- **Existing images:** On first launch, it records the current timestamp (`baseline_sec`) so it only auto-saves **new** screenshots, downloads, and WhatsApp images—without flooding your library with thousands of old photos.
