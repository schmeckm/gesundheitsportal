package app.gesundheitsportal.health

import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.NutritionRecord
import androidx.health.connect.client.records.BloodPressureRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.Vo2MaxRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit

@CapacitorPlugin(name = "PortalHealth")
class PortalHealthPlugin : Plugin() {
    private val scope = CoroutineScope(Dispatchers.IO)
    private val permissions = setOf(
        HealthPermission.getReadPermission(StepsRecord::class),
        HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
        HealthPermission.getReadPermission(WeightRecord::class),
        HealthPermission.getReadPermission(RestingHeartRateRecord::class),
        HealthPermission.getReadPermission(HeartRateVariabilityRmssdRecord::class),
        HealthPermission.getReadPermission(SleepSessionRecord::class),
        HealthPermission.getReadPermission(Vo2MaxRecord::class),
        HealthPermission.getReadPermission(ExerciseSessionRecord::class),
        HealthPermission.getReadPermission(NutritionRecord::class),
        HealthPermission.getReadPermission(BloodPressureRecord::class),
    )

    @PluginMethod
    fun requestPermissions(call: PluginCall) {
        val status = HealthConnectClient.getSdkStatus(context)
        if (status == HealthConnectClient.SDK_UNAVAILABLE) {
            call.reject("Health Connect ist auf diesem Gerät nicht verfügbar.")
            return
        }
        if (status == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) {
            val intent = Intent(Intent.ACTION_VIEW).apply {
                data = Uri.parse("market://details?id=com.google.android.apps.healthdata")
                setPackage("com.android.vending")
            }
            activity.startActivity(intent)
            call.reject("Bitte Health Connect installieren oder aktualisieren.")
            return
        }
        val intent = PermissionController.createRequestPermissionResultContract().createIntent(context, permissions)
        startActivityForResult(call, intent, "permissionsCallback")
    }

    @ActivityCallback
    fun permissionsCallback(call: PluginCall, result: ActivityResult) {
        val granted = PermissionController.createRequestPermissionResultContract().parseResult(result.resultCode, result.data)
        val ret = JSObject()
        ret.put("granted", granted.containsAll(permissions))
        call.resolve(ret)
    }

    @PluginMethod
    fun readDaily(call: PluginCall) {
        val days = (call.getInt("days") ?: 30).coerceIn(1, 90)
        scope.launch {
            try {
                val status = HealthConnectClient.getSdkStatus(context)
                if (status != HealthConnectClient.SDK_AVAILABLE) {
                    call.reject("Health Connect ist auf diesem Gerät nicht verfügbar.")
                    return@launch
                }
                val client = HealthConnectClient.getOrCreate(context)
                val zone = ZoneId.systemDefault()
                val endDate = LocalDate.now(zone)
                val startDate = endDate.minusDays((days - 1).toLong())
                val start = startDate.atStartOfDay(zone).toInstant()
                val end = endDate.plusDays(1).atStartOfDay(zone).toInstant()
                val range = TimeRangeFilter.between(start, end)
                val metrics = JSArray()

                addSum(metrics, "step_count", "count", readSteps(client, range, zone))
                addSum(metrics, "active_energy", "kcal", readEnergy(client, range, zone))
                addMean(metrics, "weight_body_mass", "kg", readWeight(client, range, zone))
                addMean(metrics, "resting_heart_rate", "count/min", readResting(client, range, zone))
                val bp = readBloodPressure(client, range, zone)
                addMean(metrics, "blood_pressure_systolic", "mmHg", bp.first)
                addMean(metrics, "blood_pressure_diastolic", "mmHg", bp.second)
                addMean(metrics, "heart_rate_variability", "ms", readHrv(client, range, zone))
                addMean(metrics, "vo2_max", "ml/(kg·min)", readVo2(client, range, zone))
                addSum(metrics, "apple_exercise_time", "min", readExercise(client, range, zone))
                addSleep(metrics, readSleep(client, range, zone))
                readNutrition(client, range, zone, metrics)

                val data = JSObject()
                data.put("metrics", metrics)
                val out = JSObject()
                out.put("data", data)
                out.put("source", "healthconnect")
                call.resolve(out)
            } catch (err: Exception) {
                call.reject(err.message ?: "Health Connect konnte nicht gelesen werden.")
            }
        }
    }

    private suspend fun readSteps(client: HealthConnectClient, range: TimeRangeFilter, zone: ZoneId): Map<String, Double> {
        val sums = mutableMapOf<String, Double>()
        for (r in client.readRecords(ReadRecordsRequest(StepsRecord::class, range)).records) {
            add(sums, day(r.startTime, zone), r.count.toDouble())
        }
        return sums
    }

    private suspend fun readEnergy(client: HealthConnectClient, range: TimeRangeFilter, zone: ZoneId): Map<String, Double> {
        val sums = mutableMapOf<String, Double>()
        for (r in client.readRecords(ReadRecordsRequest(ActiveCaloriesBurnedRecord::class, range)).records) {
            add(sums, day(r.startTime, zone), r.energy.inKilocalories)
        }
        return sums
    }

    private suspend fun readWeight(client: HealthConnectClient, range: TimeRangeFilter, zone: ZoneId): Map<String, MutableList<Double>> {
        val values = mutableMapOf<String, MutableList<Double>>()
        for (r in client.readRecords(ReadRecordsRequest(WeightRecord::class, range)).records) {
            values.getOrPut(day(r.time, zone)) { mutableListOf() }.add(r.weight.inKilograms)
        }
        return values
    }

    private suspend fun readResting(client: HealthConnectClient, range: TimeRangeFilter, zone: ZoneId): Map<String, MutableList<Double>> {
        val values = mutableMapOf<String, MutableList<Double>>()
        for (r in client.readRecords(ReadRecordsRequest(RestingHeartRateRecord::class, range)).records) {
            values.getOrPut(day(r.time, zone)) { mutableListOf() }.add(r.beatsPerMinute.toDouble())
        }
        return values
    }

    // Blutdruck: systolisch und diastolisch je Messung, pro Tag gemittelt
    private suspend fun readBloodPressure(client: HealthConnectClient, range: TimeRangeFilter, zone: ZoneId): Pair<Map<String, MutableList<Double>>, Map<String, MutableList<Double>>> {
        val sys = mutableMapOf<String, MutableList<Double>>()
        val dia = mutableMapOf<String, MutableList<Double>>()
        for (r in client.readRecords(ReadRecordsRequest(BloodPressureRecord::class, range)).records) {
            val d = day(r.time, zone)
            sys.getOrPut(d) { mutableListOf() }.add(r.systolic.inMillimetersOfMercury)
            dia.getOrPut(d) { mutableListOf() }.add(r.diastolic.inMillimetersOfMercury)
        }
        return Pair(sys, dia)
    }

    private suspend fun readHrv(client: HealthConnectClient, range: TimeRangeFilter, zone: ZoneId): Map<String, MutableList<Double>> {
        val values = mutableMapOf<String, MutableList<Double>>()
        for (r in client.readRecords(ReadRecordsRequest(HeartRateVariabilityRmssdRecord::class, range)).records) {
            values.getOrPut(day(r.time, zone)) { mutableListOf() }.add(r.heartRateVariabilityMillis)
        }
        return values
    }

    private suspend fun readVo2(client: HealthConnectClient, range: TimeRangeFilter, zone: ZoneId): Map<String, MutableList<Double>> {
        val values = mutableMapOf<String, MutableList<Double>>()
        for (r in client.readRecords(ReadRecordsRequest(Vo2MaxRecord::class, range)).records) {
            values.getOrPut(day(r.time, zone)) { mutableListOf() }.add(r.vo2MillilitersPerMinuteKilogram)
        }
        return values
    }

    private suspend fun readExercise(client: HealthConnectClient, range: TimeRangeFilter, zone: ZoneId): Map<String, Double> {
        val sums = mutableMapOf<String, Double>()
        for (r in client.readRecords(ReadRecordsRequest(ExerciseSessionRecord::class, range)).records) {
            val minutes = ChronoUnit.SECONDS.between(r.startTime, r.endTime).coerceAtLeast(0) / 60.0
            add(sums, day(r.startTime, zone), minutes)
        }
        return sums
    }

    private suspend fun readSleep(client: HealthConnectClient, range: TimeRangeFilter, zone: ZoneId): Map<String, Double> {
        val hours = mutableMapOf<String, Double>()
        for (r in client.readRecords(ReadRecordsRequest(SleepSessionRecord::class, range)).records) {
            val asleep = if (r.stages.isEmpty()) {
                ChronoUnit.SECONDS.between(r.startTime, r.endTime).coerceAtLeast(0) / 3600.0
            } else {
                r.stages.filter { it.stage != SleepSessionRecord.STAGE_TYPE_AWAKE && it.stage != SleepSessionRecord.STAGE_TYPE_OUT_OF_BED }
                    .sumOf { ChronoUnit.SECONDS.between(it.startTime, it.endTime).coerceAtLeast(0) / 3600.0 }
            }
            add(hours, day(r.endTime, zone), asleep)
        }
        return hours
    }

    private suspend fun readNutrition(client: HealthConnectClient, range: TimeRangeFilter, zone: ZoneId, metrics: JSArray) {
        val energy = mutableMapOf<String, Double>()
        val protein = mutableMapOf<String, Double>()
        val carbs = mutableMapOf<String, Double>()
        val sugar = mutableMapOf<String, Double>()
        val fiber = mutableMapOf<String, Double>()
        val fat = mutableMapOf<String, Double>()
        for (r in client.readRecords(ReadRecordsRequest(NutritionRecord::class, range)).records) {
            val d = day(r.startTime, zone)
            r.energy?.inKilocalories?.let { add(energy, d, it) }
            r.protein?.inGrams?.let { add(protein, d, it) }
            r.totalCarbohydrate?.inGrams?.let { add(carbs, d, it) }
            r.sugar?.inGrams?.let { add(sugar, d, it) }
            r.dietaryFiber?.inGrams?.let { add(fiber, d, it) }
            r.totalFat?.inGrams?.let { add(fat, d, it) }
        }
        addSum(metrics, "dietary_energy", "kcal", energy)
        addSum(metrics, "protein", "g", protein)
        addSum(metrics, "carbohydrates", "g", carbs)
        addSum(metrics, "dietary_sugar", "g", sugar)
        addSum(metrics, "fiber", "g", fiber)
        addSum(metrics, "total_fat", "g", fat)
    }

    private fun add(map: MutableMap<String, Double>, day: String, value: Double) {
        if (!value.isFinite() || value <= 0) return
        map[day] = (map[day] ?: 0.0) + value
    }

    private fun addSum(metrics: JSArray, name: String, units: String, values: Map<String, Double>) {
        if (values.isEmpty()) return
        val data = JSArray()
        for (day in values.keys.sorted()) {
            val qty = values[day] ?: continue
            if (qty <= 0) continue
            val row = JSObject()
            row.put("date", day)
            row.put("qty", qty)
            data.put(row)
        }
        if (data.length() == 0) return
        val metric = JSObject()
        metric.put("name", name)
        metric.put("units", units)
        metric.put("data", data)
        metrics.put(metric)
    }

    private fun addMean(metrics: JSArray, name: String, units: String, values: Map<String, MutableList<Double>>) {
        val means = mutableMapOf<String, Double>()
        for ((day, list) in values) {
            val clean = list.filter { it.isFinite() && it > 0 }
            if (clean.isEmpty()) continue
            means[day] = clean.average()
        }
        addSum(metrics, name, units, means)
    }

    private fun addSleep(metrics: JSArray, hours: Map<String, Double>) {
        if (hours.isEmpty()) return
        val data = JSArray()
        for (day in hours.keys.sorted()) {
            val total = hours[day] ?: continue
            if (total <= 0) continue
            val row = JSObject()
            row.put("date", day)
            row.put("totalSleep", total)
            data.put(row)
        }
        if (data.length() == 0) return
        val metric = JSObject()
        metric.put("name", "sleep_analysis")
        metric.put("units", "hr")
        metric.put("data", data)
        metrics.put(metric)
    }

    private fun day(instant: Instant, zone: ZoneId): String = instant.atZone(zone).toLocalDate().toString()
}
