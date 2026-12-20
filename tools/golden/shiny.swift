import Foundation

// Golden driver for the shiny seeds and target search. Compiled together with the unmodified native
// SeedSettings.swift, NameCharset.swift, GeneratedCharset.swift and ShinyTargets.swift.
// Deterministic: same sources give the same file, byte for byte.

struct SplitMix64 {
    var state: UInt64
    mutating func next() -> UInt64 {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }
    mutating func below(_ n: Int) -> Int { Int(next() % UInt64(n)) }
    mutating func bool() -> Bool { next() & 1 == 1 }
}

func clockId(_ c: ClockSetting) -> String {
    switch c { case .midnight: "00:00"; case .onTheHour: "XX:00"; case .notOnTheHour: "XX:01-59" }
}

func inputJSON(_ s: SeedSettings) -> [String: Any] {
    [
        "name": s.name, "gender": s.gender.rawValue, "tid": s.trainerID, "sid": s.secretID,
        "clock": clockId(s.clock), "starter": s.starter.rawValue,
        "seenZigzagoon": s.seenZigzagoon, "seenWurmple": s.seenWurmple, "seenWingull": s.seenWingull,
        "textSpeed": s.textSpeed.rawValue, "battleScene": s.battleSceneOn ? "On" : "Off",
        "battleStyle": s.battleStyle.rawValue, "sound": s.sound.rawValue,
        "buttonMode": s.buttonMode.rawValue, "frameType": s.frameType,
    ]
}

func targetJSON(_ t: ShinyTarget) -> [String: Any] {
    ["frames": t.totalFrames, "seed": SeedSettings.hex(t.seed), "changes": t.changes, "key": t.variant.key]
}

/// One search case. `keep` limits how many targets are written (nil = all); the total is always written.
func search(_ label: String, _ s: SeedSettings, minFrames: Int, maxFrames: Int, tune: Bool, keep: Int?) -> [String: Any] {
    let r = s.shinyTargets(minFrames: minFrames, maxFrames: maxFrames, tuneOptions: tune, limit: Int.max)
    let list = keep.map { Array(r.targets.prefix($0)) } ?? r.targets
    return [
        "label": label, "input": inputJSON(s), "minFrames": minFrames, "maxFrames": maxFrames, "tune": tune,
        "totalMatches": r.totalMatches, "targets": list.map(targetJSON),
    ]
}

@main
struct Driver {
    static func main() throws {
        guard CommandLine.arguments.count == 2 else {
            FileHandle.standardError.write(Data("usage: shiny <output.json>\n".utf8)); exit(2)
        }
        let path = CommandLine.arguments[1]

        // Seeds and PIDs.
        let seeds = Wishmaker.shinySeeds.map { SeedSettings.hex($0) }
        let pids = [0, 1, 0x353D, 0xF500, 0xFFFF, 0x1234, 0x8000].map { s -> [String: Any] in
            ["seed": s, "pid": String(format: "%08X", Wishmaker.pid(seed: UInt16(s))), "shiny": Wishmaker.isShiny(seed: UInt16(s))]
        }

        // The reference character R.
        var r = SeedSettings()
        r.name = "\u{FF3A}\u{FF3A}\u{FF3A}\u{FF27}\u{FF27}"
        r.trainerID = 17070; r.secretID = 2128; r.clock = .onTheHour; r.starter = .mudkip; r.seenZigzagoon = true
        r.textSpeed = .fast; r.battleSceneOn = false; r.battleStyle = .set; r.sound = .stereo; r.buttonMode = .la; r.frameType = 2

        var cases: [[String: Any]] = []
        cases.append(search("R current options 0 to 15 min", r, minFrames: 0, maxFrames: 15 * 3600 + 3599, tune: false, keep: nil))
        cases.append(search("R current options 0 to 12 min (whole minutes, ends inclusive)", r, minFrames: 0, maxFrames: 12 * 3600 + 3599, tune: false, keep: nil))
        cases.append(search("R tuned 5 to 8 min", r, minFrames: 5 * 3600, maxFrames: 8 * 3600 + 3599, tune: true, keep: 40))
        cases.append(search("R tuned 0 to 59 min", r, minFrames: 0, maxFrames: 59 * 3600 + 3599, tune: true, keep: 40))
        cases.append(search("R tuned full range", r, minFrames: -5, maxFrames: 999_999, tune: true, keep: 40))
        cases.append(search("R tuned one frame", r, minFrames: 8 * 3600 + 2 * 60 + 27, maxFrames: 8 * 3600 + 2 * 60 + 27, tune: true, keep: nil))
        cases.append(search("R empty range", r, minFrames: 100, maxFrames: 99, tune: false, keep: nil))

        // Seeded random characters: untuned over the whole range, tuned over a short window (full lists).
        let chars = GeneratedCharset.entries.map { String($0.0) }
        var rng = SplitMix64(state: 0x5A17_0000_BEEF_0002)
        for k in 0..<12 {
            var s = SeedSettings()
            let len = rng.below(8)
            s.name = (0..<len).map { _ in chars[rng.below(chars.count)] }.joined()
            s.gender = rng.bool() ? .girl : .boy
            s.trainerID = rng.below(65536); s.secretID = rng.below(65536)
            s.clock = ClockSetting.allCases[rng.below(3)]; s.starter = Starter.allCases[rng.below(3)]
            s.seenZigzagoon = rng.bool(); s.seenWurmple = rng.bool(); s.seenWingull = rng.bool()
            s.textSpeed = TextSpeed.allCases[rng.below(3)]; s.battleSceneOn = rng.bool()
            s.battleStyle = BattleStyle.allCases[rng.below(2)]; s.sound = Sound.allCases[rng.below(2)]
            s.buttonMode = ButtonMode.allCases[rng.below(3)]; s.frameType = 1 + rng.below(20)
            cases.append(search("random \(k) untuned full range", s, minFrames: 0, maxFrames: SeedSettings.maxFrames, tune: false, keep: nil))
            let start = rng.below(SeedSettings.maxFrames - 7200)
            cases.append(search("random \(k) tuned 2 min window", s, minFrames: start, maxFrames: start + 7199, tune: true, keep: nil))
        }

        let doc: [String: Any] = [
            "about": "Generated by tools/golden/gen.sh from the native RSChecksumCore sources. Do not edit.",
            "seeds": seeds, "pids": pids, "cases": cases,
        ]
        let data = try JSONSerialization.data(withJSONObject: doc, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
        try data.write(to: URL(fileURLWithPath: path))
    }
}
