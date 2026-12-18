package com.codex.novelai.novelai_mobile

import android.app.Application

/**
 * Runs crash-logger installation and streaming SharedPreferences offloading at
 * the very beginning of Android process startup, before any Activity, Service,
 * or Flutter plugin can instantiate SharedPreferencesImpl.
 */
class StudioApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        LegacyPreferenceOffloader.installCrashLogger(filesDir)
        LegacyPreferenceOffloader.offloadIfNeeded(this)
    }
}
