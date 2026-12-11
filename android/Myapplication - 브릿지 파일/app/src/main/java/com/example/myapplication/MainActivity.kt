package com.example.myapplication

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Bundle
import android.util.Log
import android.widget.Button
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.*
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.lifecycle.lifecycleScope
import androidx.work.*
import com.google.gson.annotations.SerializedName
import kotlinx.coroutines.launch
import retrofit2.Response
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.Body
import retrofit2.http.Header
import retrofit2.http.POST
import java.text.DateFormat
import java.time.Duration
import java.time.Instant
import java.util.Date
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.reflect.KClass

private const val TAG = "HealthWorker"

// 디버그 빌드에서만 로그를 남긴다 (건강 데이터가 logcat에 남지 않도록)
private fun dlog(msg: String) {
    if (BuildConfig.DEBUG) Log.d(TAG, msg)
}

val HEALTH_PERMISSIONS = setOf(
    HealthPermission.getReadPermission(StepsRecord::class),
    HealthPermission.getReadPermission(HeartRateRecord::class),
    HealthPermission.getReadPermission(DistanceRecord::class),
    HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
    HealthPermission.getReadPermission(SleepSessionRecord::class),
    HealthPermission.getReadPermission(ExerciseSessionRecord::class),
    HealthPermission.getReadPermission(OxygenSaturationRecord::class)
)

// ✅ 기기별 uid + 마지막 동기화 시각 저장소
object DeviceStore {
    private const val PREFS = "lifecoach"
    private const val KEY_UID = "device_uid"
    private const val KEY_LAST_SYNC = "last_sync_epoch_ms"

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /**
     * 예전에는 모든 기기가 "phone_test_001" 고정값을 썼다.
     * uid를 아는 사람은 누구나 그 사람의 건강 데이터를 조회할 수 있으므로,
     * 추측할 수 없는 무작위 값으로 기기마다 한 번 생성해 둔다.
     */
    fun uid(ctx: Context): String {
        val p = prefs(ctx)
        p.getString(KEY_UID, null)?.let { return it }
        val newUid = "lc-" + UUID.randomUUID().toString()
        p.edit().putString(KEY_UID, newUid).apply()
        return newUid
    }

    fun lastSync(ctx: Context): Instant? =
        prefs(ctx).getLong(KEY_LAST_SYNC, 0L).takeIf { it > 0 }?.let { Instant.ofEpochMilli(it) }

    fun setLastSync(ctx: Context, t: Instant) {
        prefs(ctx).edit().putLong(KEY_LAST_SYNC, t.toEpochMilli()).apply()
    }
}

// ✅ 메인 액티비티
class MainActivity : AppCompatActivity() {
    private lateinit var healthConnectClient: HealthConnectClient

    private val requestPermissionLauncher = registerForActivityResult(
        PermissionController.createRequestPermissionResultContract()
    ) { granted ->
        val ok = granted.containsAll(HEALTH_PERMISSIONS)
        Toast.makeText(this, if (ok) "권한이 허용되었습니다" else "일부 권한이 거부되었습니다", Toast.LENGTH_SHORT).show()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        healthConnectClient = HealthConnectClient.getOrCreate(this)

        val uid = DeviceStore.uid(this)
        val uidView = findViewById<TextView>(R.id.tv_uid)
        uidView.text = "내 기기 코드\n$uid\n(길게 눌러 복사 → 웹에서 사용자 등록)"
        uidView.setOnLongClickListener {
            val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            cm.setPrimaryClip(ClipData.newPlainText("uid", uid))
            Toast.makeText(this, "기기 코드를 복사했습니다", Toast.LENGTH_SHORT).show()
            true
        }
        showLastSync()

        findViewById<Button>(R.id.btn_request_permission).setOnClickListener {
            lifecycleScope.launch {
                val granted = healthConnectClient.permissionController.getGrantedPermissions()
                if (!granted.containsAll(HEALTH_PERMISSIONS)) {
                    requestPermissionLauncher.launch(HEALTH_PERMISSIONS)
                } else {
                    Toast.makeText(this@MainActivity, "권한이 이미 허용되어 있습니다", Toast.LENGTH_SHORT).show()
                }
            }
        }

        // 15분 주기를 기다리지 않고 즉시 한 번 동기화
        findViewById<Button>(R.id.btn_sync_now).setOnClickListener {
            Toast.makeText(this, "동기화 시작...", Toast.LENGTH_SHORT).show()
            val syncNowRequest = OneTimeWorkRequestBuilder<HealthWorker>().build()
            val wm = WorkManager.getInstance(this)
            wm.enqueue(syncNowRequest)
            wm.getWorkInfoByIdLiveData(syncNowRequest.id).observe(this) { info ->
                if (info != null && info.state.isFinished) {
                    val msg = if (info.state == WorkInfo.State.SUCCEEDED) "동기화 완료" else "동기화 실패 (네트워크/권한 확인)"
                    Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
                    showLastSync()
                }
            }
        }

        // ✅ WorkManager: 15분마다, 네트워크 연결 시에만 실행
        val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        val workRequest = PeriodicWorkRequestBuilder<HealthWorker>(15, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 1, TimeUnit.MINUTES)
            .build()
        WorkManager.getInstance(this).enqueueUniquePeriodicWork(
            "health_worker",
            ExistingPeriodicWorkPolicy.UPDATE,
            workRequest
        )
    }

    private fun showLastSync() {
        val last = DeviceStore.lastSync(this)
        findViewById<TextView>(R.id.tv_last_sync).text =
            if (last == null) "아직 동기화 기록이 없습니다"
            else "마지막 동기화: " + DateFormat.getDateTimeInstance().format(Date.from(last))
    }
}

// ✅ WorkManager
class HealthWorker(appContext: Context, workerParams: WorkerParameters) :
    CoroutineWorker(appContext, workerParams) {

    private val client = HealthConnectClient.getOrCreate(appContext)

    override suspend fun doWork(): Result {
        return try {
            val granted = client.permissionController.getGrantedPermissions()
            if (!granted.containsAll(HEALTH_PERMISSIONS)) {
                Log.w(TAG, "권한 없음")
                return Result.failure()
            }

            val uid = DeviceStore.uid(applicationContext)
            val end = Instant.now()
            // 예전에는 "지금부터 15분 전"만 읽어서, 워커가 늦게 돌거나 폰이 꺼져 있던 동안의
            // 데이터가 영영 누락됐다. 마지막 성공 시각부터(10분 겹치게) 읽고, 서버는 upsert로 중복을 처리한다.
            val maxBack = end.minus(Duration.ofDays(7))
            val since = (DeviceStore.lastSync(applicationContext)?.minus(Duration.ofMinutes(10))
                ?: end.minus(Duration.ofDays(1))).let { if (it.isBefore(maxBack)) maxBack else it }
            // 수면/운동은 세션이 길어서 최소 하루는 다시 읽는다
            val sessionSince = minOf(since, end.minus(Duration.ofDays(1)))

            val range = TimeRangeFilter.between(since, end)
            val sessionRange = TimeRangeFilter.between(sessionSince, end)

            var ok = true
            ok = send("걸음", readAll(StepsRecord::class, range).map {
                StepData(uid, it.count, it.startTime.toString(), it.endTime.toString())
            }) { d, t -> HealthSender.api.sendSteps(d, t) } && ok

            ok = send("심박수", readAll(HeartRateRecord::class, range).flatMap { r ->
                r.samples.map { HeartRateData(uid, it.beatsPerMinute.toDouble(), it.time.toString()) }
            }) { d, t -> HealthSender.api.sendHeartRate(d, t) } && ok

            ok = send("거리", readAll(DistanceRecord::class, range).map {
                DistanceData(uid, it.distance.inMeters, it.startTime.toString(), it.endTime.toString())
            }) { d, t -> HealthSender.api.sendDistance(d, t) } && ok

            ok = send("칼로리", readAll(ActiveCaloriesBurnedRecord::class, range).map {
                CalorieData(uid, it.energy.inKilocalories, it.startTime.toString(), it.endTime.toString())
            }) { d, t -> HealthSender.api.sendCalories(d, t) } && ok

            ok = send("수면", readAll(SleepSessionRecord::class, sessionRange).map {
                SleepData(uid, (it.title ?: "Sleep Session").take(50), it.startTime.toString(), it.endTime.toString())
            }) { d, t -> HealthSender.api.sendSleep(d, t) } && ok

            ok = send("운동", readAll(ExerciseSessionRecord::class, sessionRange).map {
                ExerciseData(uid, it.startTime.toString(), it.endTime.toString(), it.exerciseType.toString())
            }) { d, t -> HealthSender.api.sendExercise(d, t) } && ok

            ok = send("산소포화도", readAll(OxygenSaturationRecord::class, sessionRange).map {
                OxygenData(uid, it.percentage.value, it.time.toString())
            }) { d, t -> HealthSender.api.sendOxygen(d, t) } && ok

            if (ok) {
                DeviceStore.setLastSync(applicationContext, end)
                Result.success()
            } else {
                Result.retry()
            }
        } catch (e: Exception) {
            Log.e(TAG, "동기화 오류: ${e.javaClass.simpleName}")
            Result.retry()
        }
    }

    // Health Connect는 한 번에 최대 1000건씩 주므로 pageToken으로 끝까지 읽는다
    private suspend fun <T : Record> readAll(type: KClass<T>, filter: TimeRangeFilter): List<T> {
        val out = mutableListOf<T>()
        var token: String? = null
        do {
            val res = client.readRecords(ReadRecordsRequest(type, filter, pageToken = token))
            out += res.records
            token = res.pageToken
        } while (token != null)
        return out
    }

    // 예전에는 enqueue(비동기)로 보내고 결과를 기다리지 않아, 전송이 실패해도 "성공"으로 끝났다.
    // 이제 실제 응답을 확인하고, 서버 한도(5000건)보다 작게 나눠 보낸다.
    private suspend fun <T> send(
        name: String,
        data: List<T>,
        call: suspend (List<T>, String) -> Response<Unit>
    ): Boolean {
        if (data.isEmpty()) return true
        for (chunk in data.chunked(1000)) {
            val res = call(chunk, HealthSender.authHeader)
            if (!res.isSuccessful) {
                Log.e(TAG, "$name 전송 실패: HTTP ${res.code()}")
                return false
            }
        }
        dlog("$name ${data.size}건 전송 완료")
        return true
    }
}

// ✅ 서버 전송 모듈 — 주소/토큰은 local.properties → BuildConfig 로 주입
object HealthSender {
    val authHeader = "Bearer ${BuildConfig.API_TOKEN}"

    val api: ApiService by lazy {
        Retrofit.Builder()
            .baseUrl(BuildConfig.API_BASE_URL.let { if (it.endsWith("/")) it else "$it/" })
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(ApiService::class.java)
    }
}

// ✅ DTO (백엔드가 각 항목마다 uid를 필수로 요구함)
data class StepData(val uid: String, val count: Long, @SerializedName("start_time") val startTime: String, @SerializedName("end_time") val endTime: String)
data class HeartRateData(val uid: String, val bpm: Double, val time: String)
data class DistanceData(val uid: String, @SerializedName("distance") val distanceMeters: Double, @SerializedName("start_time") val startTime: String, @SerializedName("end_time") val endTime: String)
data class CalorieData(val uid: String, @SerializedName("calories_kcal") val energyKcal: Double, @SerializedName("start_time") val startTime: String, @SerializedName("end_time") val endTime: String)
data class SleepData(val uid: String, val title: String, @SerializedName("start_time") val startTime: String, @SerializedName("end_time") val endTime: String)
data class ExerciseData(val uid: String, @SerializedName("start_time") val startTime: String, @SerializedName("end_time") val endTime: String, @SerializedName("exercise_type") val exerciseType: String)
data class OxygenData(val uid: String, val percentage: Double, val time: String)

// ✅ Retrofit API (suspend → 응답을 실제로 기다림)
interface ApiService {
    @POST("v1/ingest/steps") suspend fun sendSteps(@Body data: List<StepData>, @Header("Authorization") token: String): Response<Unit>
    @POST("v1/ingest/heartrate") suspend fun sendHeartRate(@Body data: List<HeartRateData>, @Header("Authorization") token: String): Response<Unit>
    @POST("v1/ingest/distance") suspend fun sendDistance(@Body data: List<DistanceData>, @Header("Authorization") token: String): Response<Unit>
    @POST("v1/ingest/calories") suspend fun sendCalories(@Body data: List<CalorieData>, @Header("Authorization") token: String): Response<Unit>
    @POST("v1/ingest/sleep") suspend fun sendSleep(@Body data: List<SleepData>, @Header("Authorization") token: String): Response<Unit>
    @POST("v1/ingest/exercise") suspend fun sendExercise(@Body data: List<ExerciseData>, @Header("Authorization") token: String): Response<Unit>
    @POST("v1/ingest/oxygen") suspend fun sendOxygen(@Body data: List<OxygenData>, @Header("Authorization") token: String): Response<Unit>
}
