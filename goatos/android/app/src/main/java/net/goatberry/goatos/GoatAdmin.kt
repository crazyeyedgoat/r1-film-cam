package net.goatberry.goatos

import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter

/**
 * goat_os as the G1's device owner (set once from the Pi with
 *   adb shell dpm set-device-owner net.goatberry.goatos/.GoatAdmin
 * ). That is what lets it be the only face the G1 has: no Android pull-down, no lock screen,
 * always the home screen, and a restart it can do itself.
 */
class GoatAdmin : DeviceAdminReceiver() {
    companion object {
        fun component(c: Context) = ComponentName(c, GoatAdmin::class.java)
        fun dpm(c: Context) = c.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        fun isOwner(c: Context) = dpm(c).isDeviceOwnerApp(c.packageName)

        /** called on every start: harmless when goat_os isn't the owner */
        fun lockDown(a: MainActivity) {
            if (!isOwner(a)) return
            val d = dpm(a); val admin = component(a)
            try { d.setStatusBarDisabled(admin, true) } catch (_: Exception) {}     // no Android pull-down
            try { d.setKeyguardDisabled(admin, true) } catch (_: Exception) {}      // no Android lock screen
            try {                                                                   // keep Tailscale connected (LAN still allowed)
                a.packageManager.getPackageInfo("com.tailscale.ipn", 0)
                if (d.getAlwaysOnVpnPackage(admin) != "com.tailscale.ipn") d.setAlwaysOnVpnPackage(admin, "com.tailscale.ipn", false)
            } catch (_: Exception) {}
            try {
                val home = IntentFilter(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_HOME); addCategory(Intent.CATEGORY_DEFAULT) }
                d.addPersistentPreferredActivity(admin, home, ComponentName(a, MainActivity::class.java))
            } catch (_: Exception) {}
        }

        /** hand the G1 back to plain Android (from goat_os settings): pull-down and lock screen return */
        fun release(a: MainActivity) {
            if (!isOwner(a)) return
            val d = dpm(a); val admin = component(a)
            try { d.setStatusBarDisabled(admin, false) } catch (_: Exception) {}
            try { d.clearPackagePersistentPreferredActivities(admin, a.packageName) } catch (_: Exception) {}
            @Suppress("DEPRECATION") d.clearDeviceOwnerApp(a.packageName)
        }
    }
}
