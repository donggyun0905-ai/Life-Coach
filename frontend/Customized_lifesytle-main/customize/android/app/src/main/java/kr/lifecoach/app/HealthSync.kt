package kr.lifecoach.app

import android.content.Context
import android.util.Log
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.*
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.work.*
import com.google.gson.annotations.SerializedName
import retrofit2.Response
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.Body
import retrofit2.http.Header
import retrofit2.http.POST
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.reflect.KClass

private const val TAG = "HealthSync"

// 디버그 빌드에서만 로그 (건강 수치가 logcat에 남지 않도록)
private fun dlog(msg: String) {
    if (BuildConfig.DEBUG) Log.d(TAG, msg)
}

object HealthSync {
    val PERMISSIONS = setOf(
        HealthPermission.getReadPermission(StepsRecord::class),
        HealthPermission.getReadPermission(HeartRateRecord::class),
        HealthPermission.getReadPermission(DistanceRecord::class),
        HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
        HealthPermission.getReadPermission(SleepSessionRecord::class),
        HealthPermission.getReadPermission(ExerciseSessionRecord::class),
        HealthPermission.getReadPermission(OxygenSaturationRecord::class)
    )

    private const val WORK_NAME = "health_worker"

    fun isAvailable(ctx: Context) =
        HealthConnectClient.getSdkStatus(ctx) == HealthConnectClient.SDK_AVAILABLE

    /** 15분마다, 네트워크가 있을 때 자동 전송 */
    fun schedulePeriodic(ctx: Context) {
        val request = PeriodicWorkRequestBuilder<HealthWorker>(15, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 1, TimeUnit.MINUTES)
            .build()
        WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.UPDATE, request)
    }

    fun syncNowRequest(): OneTimeWorkRequest = OneTimeWorkRequestBuilder<HealthWorker>().build()
}

// ✅ 기기별 uid + 마지막 동기화 시각
object DeviceStore {
    private const val PREFS = "lifecoach"
    private const val KEY_UID = "device_uid"
    private const val KEY_LAST_SYNC = "last_sync_epoch_ms"

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** 추측할 수 없는 무작위 uid를 기기마다 한 번 생성 */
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

// ✅ Health Connect → 서버 전송 작업
class HealthWorker(appContext: Context, params: WorkerParameters) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        if (!HealthSync.isAvailable(applicationContext)) return Result.failure()
        val client = HealthConnectClient.getOrCreate(applicationContext)
        return try {
            if (!client.permissionController.getGrantedPermissions().containsAll(HealthSync.PERMISSIONS)) {
                Log.w(TAG, "권한 없음")
                return Result.failure()
            }

            val uid = DeviceStore.uid(applicationContext)
            val end = Instant.now()
            // 마지막 성공 시각부터(10분 겹치게) 읽는다. 서버가 upsert로 중복 처리.
            val maxBack = end.minus(Duration.ofDays(7))
            val since = (DeviceStore.lastSync(applicationContext)?.minus(Duration.ofMinutes(10))
                ?: end.minus(Duration.ofDays(1))).let { if (it.isBefore(maxBack)) maxBack else it }
            val sessionSince = minOf(since, end.minus(Duration.ofDays(1)))
            val range = TimeRangeFilter.between(since, end)
            val sessionRange = TimeRangeFilter.between(sessionSince, end)
            val api = HealthSender.api

            var ok = true
            ok = send("걸음", client.readAll(StepsRecord::class, range).map {
                StepData(uid, it.count, it.startTime.toString(), it.endTime.toString())
            }) { d, t -> api.sendSteps(d, t) } && ok

            ok = send("심박수", client.readAll(HeartRateRecord::class, range).flatMap { r ->
                r.samples.map { HeartRateData(uid, it.beatsPerMinute.toDouble(), it.time.toString()) }
            }) { d, t -> api.sendHeartRate(d, t) } && ok

            ok = send("거리", client.readAll(DistanceRecord::class, range).map {
                DistanceData(uid, it.distance.inMeters, it.startTime.toString(), it.endTime.toString())
            }) { d, t -> api.sendDistance(d, t) } && ok

            ok = send("칼로리", client.readAll(ActiveCaloriesBurnedRecord::class, range).map {
                CalorieData(uid, it.energy.inKilocalories, it.startTime.toString(), it.endTime.toString())
            }) { d, t -> api.sendCalories(d, t) } && ok

            ok = send("수면", client.readAll(SleepSessionRecord::class, sessionRange).map {
                SleepData(uid, (it.title ?: "Sleep Session").take(50), it.startTime.toString(), it.endTime.toString())
            }) { d, t -> api.sendSleep(d, t) } && ok

            ok = send("운동", client.readAll(ExerciseSessionRecord::class, sessionRange).map {
                ExerciseData(uid, it.startTime.toString(), it.endTime.toString(), it.exerciseType.toString())
            }) { d, t -> api.sendExercise(d, t) } && ok

            ok = send("산소포화도", client.readAll(OxygenSaturationRecord::class, sessionRange).map {
                OxygenData(uid, it.percentage.value, it.time.toString())
            }) { d, t -> api.sendOxygen(d, t) } && ok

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
    private suspend fun <T : Record> HealthConnectClient.readAll(type: KClass<T>, filter: TimeRangeFilter): List<T> {
        val out = mutableListOf<T>()
        var token: String? = null
        do {
            val res = readRecords(ReadRecordsRequest(type, filter, pageToken = token))
            out += res.records
            token = res.pageToken
        } while (token != null)
        return out
    }

    // 서버 한도(5000건)보다 작게 나눠 보내고, 실제 응답을 확인한다
    private suspend fun <T> send(name: String, data: List<T>, call: suspend (List<T>, String) -> Response<Unit>): Boolean {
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

// ✅ 서버 전송 모듈 — 주소/토큰은 local.properties → BuildConfig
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

data class StepData(val uid: String, val count: Long, @SerializedName("start_time") val startTime: String, @SerializedName("end_time") val endTime: String)
data class HeartRateData(val uid: String, val bpm: Double, val time: String)
data class DistanceData(val uid: String, @SerializedName("distance") val distanceMeters: Double, @SerializedName("start_time") val startTime: String, @SerializedName("end_time") val endTime: String)
data class CalorieData(val uid: String, @SerializedName("calories_kcal") val energyKcal: Double, @SerializedName("start_time") val startTime: String, @SerializedName("end_time") val endTime: String)
data class SleepData(val uid: String, val title: String, @SerializedName("start_time") val startTime: String, @SerializedName("end_time") val endTime: String)
data class ExerciseData(val uid: String, @SerializedName("start_time") val startTime: String, @SerializedName("end_time") val endTime: String, @SerializedName("exercise_type") val exerciseType: String)
data class OxygenData(val uid: String, val percentage: Double, val time: String)

interface ApiService {
    @POST("v1/ingest/steps") suspend fun sendSteps(@Body data: List<StepData>, @Header("Authorization") token: String): Response<Unit>
    @POST("v1/ingest/heartrate") suspend fun sendHeartRate(@Body data: List<HeartRateData>, @Header("Authorization") token: String): Response<Unit>
    @POST("v1/ingest/distance") suspend fun sendDistance(@Body data: List<DistanceData>, @Header("Authorization") token: String): Response<Unit>
    @POST("v1/ingest/calories") suspend fun sendCalories(@Body data: List<CalorieData>, @Header("Authorization") token: String): Response<Unit>
    @POST("v1/ingest/sleep") suspend fun sendSleep(@Body data: List<SleepData>, @Header("Authorization") token: String): Response<Unit>
    @POST("v1/ingest/exercise") suspend fun sendExercise(@Body data: List<ExerciseData>, @Header("Authorization") token: String): Response<Unit>
    @POST("v1/ingest/oxygen") suspend fun sendOxygen(@Body data: List<OxygenData>, @Header("Authorization") token: String): Response<Unit>
}
