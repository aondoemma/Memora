package com.aondoaver.memora

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

object MemoraNotifications {
    const val CHANNEL_ACTIVITY = "memora_activity"
    const val CHANNEL_PRO_TIPS = "memora_pro_tips"
    const val PREFS_NAME = "memora_notifications"
    const val EXTRA_OPEN_TAB = "memora_open_tab"

    private const val ALARM_REQUEST_CODE = 4201
    private const val PRO_NOTIFICATION_ID = 4202
    private const val KEY_ENABLED = "pro_reminder_enabled"
    private const val KEY_IS_PRO = "user_is_pro"
    private const val KEY_NEXT_AT = "pro_reminder_next_at"
    private const val KEY_COPY_INDEX = "pro_reminder_copy_idx"
    private const val DAY_MS = AlarmManager.INTERVAL_DAY

    private val PRO_MESSAGES = arrayOf(
        "Back up 5,000+ photos in HD" to "Upgrade to Memora Pro for expanded cloud storage, Smart Organize, and unlimited AI chat.",
        "Ask Memora with live Web Search" to "Memora Pro unlocks live web-grounded answers, unlimited scene tagging, and batch re-indexing.",
        "Organize faster with Smart Albums" to "Let Memora Pro automatically group your library by trip, lighting, and moment."
    )

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return

        val activityChannel = NotificationChannel(
            CHANNEL_ACTIVITY,
            "Activity & AI Replies",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "AI replies when you leave the app, completed backups, and auto-saved media."
        }

        val proChannel = NotificationChannel(
            CHANNEL_PRO_TIPS,
            "Memora Pro Highlights",
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = "Optional daily highlights about Memora Pro features."
        }

        mgr.createNotificationChannel(activityChannel)
        mgr.createNotificationChannel(proChannel)
    }

    fun hasPermission(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    fun show(
        context: Context,
        channelId: String,
        title: String,
        body: String,
        targetTab: String? = null,
        notificationId: Int = (System.currentTimeMillis() and 0x7FFFFFFF).toInt()
    ) {
        if (!hasPermission(context)) return
        ensureChannels(context)

        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            if (!targetTab.isNullOrBlank()) {
                putExtra(EXTRA_OPEN_TAB, targetTab)
            }
        }
        val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val pendingIntent = PendingIntent.getActivity(context, notificationId, openIntent, piFlags)

        val priority = if (channelId == CHANNEL_ACTIVITY) {
            NotificationCompat.PRIORITY_HIGH
        } else {
            NotificationCompat.PRIORITY_DEFAULT
        }

        val notification = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title.take(80))
            .setContentText(body.take(240))
            .setStyle(NotificationCompat.BigTextStyle().bigText(body.take(400)))
            .setPriority(priority)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        runCatching {
            NotificationManagerCompat.from(context).notify(notificationId, notification)
        }
    }

    private fun alarmPendingIntent(context: Context): PendingIntent {
        val intent = Intent(context, ProReminderReceiver::class.java)
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        return PendingIntent.getBroadcast(context, ALARM_REQUEST_CODE, intent, flags)
    }

    fun syncProReminder(context: Context, enabled: Boolean, isPro: Boolean) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit()
            .putBoolean(KEY_ENABLED, enabled)
            .putBoolean(KEY_IS_PRO, isPro)
            .apply()

        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val pi = alarmPendingIntent(context)

        if (!enabled || isPro) {
            runCatching { alarmManager.cancel(pi) }
            prefs.edit().remove(KEY_NEXT_AT).apply()
            return
        }

        val now = System.currentTimeMillis()
        val existingNext = prefs.getLong(KEY_NEXT_AT, 0L)
        if (existingNext > now) {
            // Already scheduled for a future time; don't push the 24h clock forward on every launch.
            return
        }

        val triggerAt = now + DAY_MS
        prefs.edit().putLong(KEY_NEXT_AT, triggerAt).apply()
        runCatching {
            alarmManager.setInexactRepeating(
                AlarmManager.RTC_WAKEUP,
                triggerAt,
                DAY_MS,
                pi
            )
        }
    }

    fun rescheduleAfterBoot(context: Context) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val enabled = prefs.getBoolean(KEY_ENABLED, true)
        val isPro = prefs.getBoolean(KEY_IS_PRO, false)
        prefs.edit().remove(KEY_NEXT_AT).apply()
        syncProReminder(context, enabled, isPro)
    }

    fun fireScheduledProReminder(context: Context) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val enabled = prefs.getBoolean(KEY_ENABLED, true)
        val isPro = prefs.getBoolean(KEY_IS_PRO, false)
        if (!enabled || isPro) {
            syncProReminder(context, enabled, isPro)
            return
        }

        val nextAt = System.currentTimeMillis() + DAY_MS
        val idx = prefs.getInt(KEY_COPY_INDEX, 0) % PRO_MESSAGES.size
        prefs.edit()
            .putLong(KEY_NEXT_AT, nextAt)
            .putInt(KEY_COPY_INDEX, (idx + 1) % PRO_MESSAGES.size)
            .apply()

        val (title, body) = PRO_MESSAGES[idx]
        show(
            context = context,
            channelId = CHANNEL_PRO_TIPS,
            title = title,
            body = body,
            targetTab = "pro",
            notificationId = PRO_NOTIFICATION_ID
        )
    }
}

class ProReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        MemoraNotifications.fireScheduledProReminder(context.applicationContext)
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action == Intent.ACTION_BOOT_COMPLETED) {
            MemoraNotifications.rescheduleAfterBoot(context.applicationContext)
        }
    }
}
