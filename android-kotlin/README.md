# Memora Android App (Full-Screen Kotlin + Auto-Save)

This folder is a complete, ready-to-open **Android Studio** Kotlin project (`com.aondoaver.memora`) for **https://memora-k4ft.onrender.com**.

## What It Gives You
- **No Chrome URL bar:** Runs Memora full-screen with proper Android status/navigation bar padding in both light and dark mode.
- **Real Auto-Saving:** Automatically detects new images saved to **Screenshots**, **Downloads**, and **WhatsApp** folders and imports them directly into Memora (no duplicates, keeps the real capture date, runs AI scene tagging).
- **Share → Memora:** Accepts single or multiple shared images from WhatsApp, Chrome, Gallery, or any other Android app.
- **File Picker & Offline Retry:** Supports selecting photos/videos via the **Add** button and shows a clean retry screen if the server is waking up or offline.

## How to Build the APK (Android Studio)
1. First, push this repo to GitHub and wait for Render (`https://memora-k4ft.onrender.com`) to finish deploying.
2. Open **Android Studio** → **Open** → select the **`android-kotlin`** folder in this repo.
3. Wait for Gradle Sync to finish (it downloads the AndroidX libraries automatically).
4. Optional: add your Memora launcher icon via **File → New → Image Asset** using `public/pwa-512x512.png`.
5. Click **Build → Generate App Bundles or APKs → Generate APKs** (or **Generate Signed Bundle / APK** for release).
6. Uninstall the old TWA Memora APK on your phone, install the new APK, open Memora, and tap **Allow** when asked for photo access.

## Good to Know
- **Sign-In:** Google blocks OAuth popups inside plain Android `WebView` (`disallowed_useragent`). Sign in using **Email & Password** inside this Kotlin app.
- **New Images Only:** On first launch, it saves the current timestamp (`baseline_sec`) so only **new** screenshots, downloads, and WhatsApp images taken after setup auto-save (it won't flood your library with thousands of old photos).
