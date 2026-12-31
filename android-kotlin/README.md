# Memora Android App (Full-Screen Kotlin + Auto-Save)

No laptop or Android Studio needed—**GitHub Actions builds your APK in the cloud** so you can download and install it straight from your phone.

## Phone-Only Install Steps
1. Push this repo to **GitHub**.
2. Wait about 2–4 minutes (GitHub automatically builds the APK from `.github/workflows/build-android-apk.yml`).
3. On your phone, open your repo on **`github.com`** → tap the **Actions** tab.
4. Tap the latest green workflow run (**Build Memora Android APK**).
   - If you don’t see one yet, tap **Build Memora Android APK** → **Run workflow**.
5. Scroll to **Artifacts** and tap **`memora-android-apk`** to download the ZIP.
6. Unzip it in your phone’s **Files** app, tap **`app-debug.apk`**, allow installing from Files/Chrome if prompted, and install.
   - Uninstall the old Memora APK first if Android says the package conflicts.
7. Open **Memora**, tap **Allow** for photo access, and sign in with **Email & Password** (Google blocks OAuth popups inside plain Android WebViews).

## What’s Included
- **No Chrome URL bar:** Full-screen view of `https://memora-k4ft.onrender.com` with your Memora launcher icon and proper light/dark status bar padding.
- **Auto-Saving:** Automatically detects new images saved to **Screenshots**, **Downloads**, and **WhatsApp** folders and imports them into Memora (no duplicates, keeps capture dates).
- **Share → Memora:** Accepts single or multiple shared images directly from WhatsApp, Chrome, and Gallery.
