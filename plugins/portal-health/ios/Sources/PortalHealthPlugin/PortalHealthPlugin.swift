import Foundation
import Capacitor
import HealthKit

@objc(PortalHealthPlugin)
public class PortalHealthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PortalHealthPlugin"
    public let jsName = "PortalHealth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestPermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readDaily", returnType: CAPPluginReturnPromise)
    ]

    private let store = HKHealthStore()

    private var readTypes: Set<HKObjectType> {
        var types = Set<HKObjectType>()
        let ids: [HKQuantityTypeIdentifier] = [
            .restingHeartRate, .heartRateVariabilitySDNN, .bloodPressureSystolic, .bloodPressureDiastolic, .bodyMass, .stepCount, .activeEnergyBurned,
            .vo2Max, .appleExerciseTime, .dietaryEnergyConsumed, .dietaryProtein, .dietaryCarbohydrates,
            .dietarySugar, .dietaryFiber, .dietaryFatTotal
        ]
        for id in ids {
            if let type = HKQuantityType.quantityType(forIdentifier: id) { types.insert(type) }
        }
        if let sleep = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) { types.insert(sleep) }
        return types
    }

    @objc override public func requestPermissions(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.reject("HealthKit ist auf diesem Gerät nicht verfügbar.")
            return
        }
        store.requestAuthorization(toShare: [], read: readTypes) { ok, error in
            if let error = error {
                call.reject(error.localizedDescription)
                return
            }
            call.resolve(["granted": ok])
        }
    }

    @objc func readDaily(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.reject("HealthKit ist auf diesem Gerät nicht verfügbar.")
            return
        }
        let days = max(1, min(call.getInt("days") ?? 30, 90))
        let calendar = Calendar.current
        let end = Date()
        guard let start = calendar.date(byAdding: .day, value: -(days - 1), to: calendar.startOfDay(for: end)) else {
            call.reject("Zeitraum ungültig")
            return
        }

        let group = DispatchGroup()
        let lock = NSLock()
        var metrics: [[String: Any]] = []
        var firstError: String?

        func addMetric(_ name: String, _ units: String, _ data: [[String: Any]]) {
            guard !data.isEmpty else { return }
            lock.lock()
            metrics.append(["name": name, "units": units, "data": data])
            lock.unlock()
        }

        func fail(_ message: String) {
            lock.lock()
            if firstError == nil { firstError = message }
            lock.unlock()
        }

        let quantities: [(HKQuantityTypeIdentifier, String, String, HKUnit, HKStatisticsOptions, Double)] = [
            (.bloodPressureSystolic, "blood_pressure_systolic", "mmHg", HKUnit.millimeterOfMercury(), .discreteAverage, 1),
            (.bloodPressureDiastolic, "blood_pressure_diastolic", "mmHg", HKUnit.millimeterOfMercury(), .discreteAverage, 1),
            (.restingHeartRate, "resting_heart_rate", "count/min", HKUnit.count().unitDivided(by: .minute()), .discreteAverage, 1),
            (.heartRateVariabilitySDNN, "heart_rate_variability", "ms", HKUnit.secondUnit(with: .milli), .discreteAverage, 1),
            (.bodyMass, "weight_body_mass", "kg", .gramUnit(with: .kilo), .discreteAverage, 1),
            (.stepCount, "step_count", "count", .count(), .cumulativeSum, 1),
            (.activeEnergyBurned, "active_energy", "kcal", .kilocalorie(), .cumulativeSum, 1),
            (.vo2Max, "vo2_max", "ml/(kg·min)", HKUnit(from: "ml/kg*min"), .discreteAverage, 1),
            (.appleExerciseTime, "apple_exercise_time", "min", .minute(), .cumulativeSum, 1),
            (.dietaryEnergyConsumed, "dietary_energy", "kcal", .kilocalorie(), .cumulativeSum, 1),
            (.dietaryProtein, "protein", "g", .gram(), .cumulativeSum, 1),
            (.dietaryCarbohydrates, "carbohydrates", "g", .gram(), .cumulativeSum, 1),
            (.dietarySugar, "dietary_sugar", "g", .gram(), .cumulativeSum, 1),
            (.dietaryFiber, "fiber", "g", .gram(), .cumulativeSum, 1),
            (.dietaryFatTotal, "total_fat", "g", .gram(), .cumulativeSum, 1)
        ]

        for item in quantities {
            guard let type = HKQuantityType.quantityType(forIdentifier: item.0) else { continue }
            group.enter()
            dailyQuantity(type: type, unit: item.3, options: item.4, start: start, end: end, calendar: calendar) { result in
                switch result {
                case .success(let data): addMetric(item.1, item.2, data)
                case .failure(let error): fail(error.localizedDescription)
                }
                group.leave()
            }
        }

        group.enter()
        dailySleep(start: start, end: end, calendar: calendar) { result in
            switch result {
            case .success(let data): addMetric("sleep_analysis", "hr", data)
            case .failure(let error): fail(error.localizedDescription)
            }
            group.leave()
        }

        group.notify(queue: .main) {
            if metrics.isEmpty, let firstError = firstError {
                call.reject(firstError)
                return
            }
            call.resolve(["data": ["metrics": metrics], "source": "healthkit"])
        }
    }

    private func dailyQuantity(type: HKQuantityType, unit: HKUnit, options: HKStatisticsOptions, start: Date, end: Date, calendar: Calendar, done: @escaping (Result<[[String: Any]], Error>) -> Void) {
        let interval = DateComponents(day: 1)
        let query = HKStatisticsCollectionQuery(quantityType: type, quantitySamplePredicate: nil, options: options, anchorDate: start, intervalComponents: interval)
        query.initialResultsHandler = { _, collection, error in
            if let error = error {
                done(.failure(error))
                return
            }
            var data: [[String: Any]] = []
            collection?.enumerateStatistics(from: start, to: end) { stats, _ in
                let quantity = options.contains(.cumulativeSum) ? stats.sumQuantity() : stats.averageQuantity()
                guard let quantity = quantity else { return }
                let value = quantity.doubleValue(for: unit)
                guard value.isFinite, value > 0 else { return }
                data.append(["date": Self.day(stats.startDate, calendar), "qty": value])
            }
            done(.success(data))
        }
        store.execute(query)
    }

    private func dailySleep(start: Date, end: Date, calendar: Calendar, done: @escaping (Result<[[String: Any]], Error>) -> Void) {
        guard let type = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) else {
            done(.success([]))
            return
        }
        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)
        let query = HKSampleQuery(sampleType: type, predicate: predicate, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, error in
            if let error = error {
                done(.failure(error))
                return
            }
            var hours: [String: Double] = [:]
            for sample in (samples as? [HKCategorySample]) ?? [] {
                guard Self.isAsleep(sample.value) else { continue }
                let seconds = sample.endDate.timeIntervalSince(sample.startDate)
                guard seconds > 0 else { continue }
                let day = Self.day(sample.endDate, calendar)
                hours[day, default: 0] += seconds / 3600
            }
            let data = hours.keys.sorted().compactMap { day -> [String: Any]? in
                guard let total = hours[day], total > 0 else { return nil }
                return ["date": day, "totalSleep": total]
            }
            done(.success(data))
        }
        store.execute(query)
    }

    private static func isAsleep(_ value: Int) -> Bool {
        if #available(iOS 16.0, *) {
            return value == HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue
                || value == HKCategoryValueSleepAnalysis.asleepCore.rawValue
                || value == HKCategoryValueSleepAnalysis.asleepDeep.rawValue
                || value == HKCategoryValueSleepAnalysis.asleepREM.rawValue
                || value == HKCategoryValueSleepAnalysis.asleep.rawValue
        }
        return value == HKCategoryValueSleepAnalysis.asleep.rawValue
    }

    private static func day(_ date: Date, _ calendar: Calendar) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
}
