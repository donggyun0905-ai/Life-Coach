package kr.lifecoach.app

import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.work.WorkInfo
import androidx.work.WorkManager
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * 웹 화면(React)에서 부르는 네이티브 기능.
 * JS: registerPlugin('LifeCoach') → getStatus / requestHealthPermissions / syncNow / openHealthConnect
 */
@CapacitorPlugin(name = "LifeCoach")
class LifeCoachPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val permissionContract = PermissionController.createRequestPermissionResultContract()

    private suspend fun status(): JSObject {
        val ctx = context
        val available = HealthSync.isAvailable(ctx)
        val granted = if (available) {
            HealthConnectClient.getOrCreate(ctx).permissionController.getGrantedPermissions().containsAll(HealthSync.PERMISSIONS)
        } else false
        return JSObject().apply {
            put("uid", DeviceStore.uid(ctx))
            put("healthConnectAvailable", available)
            put("permissionsGranted", granted)
            put("lastSync", DeviceStore.lastSync(ctx)?.toString())
        }
    }

    @PluginMethod
    fun getStatus(call: PluginCall) {
        scope.launch {
            try {
                call.resolve(status())
            } catch (e: Exception) {
                call.reject("상태를 확인하지 못했어요", e)
            }
        }
    }

    @PluginMethod
    fun requestHealthPermissions(call: PluginCall) {
        if (!HealthSync.isAvailable(context)) {
            call.reject("Health Connect를 사용할 수 없어요", "UNAVAILABLE")
            return
        }
        val intent = permissionContract.createIntent(context, HealthSync.PERMISSIONS)
        startActivityForResult(call, intent, "onPermissionResult")
    }

    @ActivityCallback
    fun onPermissionResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        permissionContract.parseResult(result.resultCode, result.data)
        scope.launch {
            val s = status()
            if (s.getBool("permissionsGranted") == true) HealthSync.schedulePeriodic(context)
            call.resolve(s)
        }
    }

    @PluginMethod
    fun syncNow(call: PluginCall) {
        val wm = WorkManager.getInstance(context)
        val request = HealthSync.syncNowRequest()
        wm.enqueue(request)
        scope.launch {
            val info = wm.getWorkInfoByIdFlow(request.id).first { it == null || it.state.isFinished }
            val s = status()
            s.put("success", info?.state == WorkInfo.State.SUCCEEDED)
            call.resolve(s)
        }
    }

    /** Health Connect 앱 설치 화면(없을 때) 또는 설정 화면 열기 */
    @PluginMethod
    fun openHealthConnect(call: PluginCall) {
        val pkg = "com.google.android.apps.healthdata"
        val intent = if (HealthConnectClient.getSdkStatus(context, pkg) == HealthConnectClient.SDK_AVAILABLE) {
            Intent("androidx.health.ACTION_HEALTH_CONNECT_SETTINGS")
        } else {
            Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$pkg&url=healthconnect%3A%2F%2Fonboarding"))
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(intent)
            call.resolve()
        } catch (e: Exception) {
            call.reject("열 수 없어요", e)
        }
    }
}
