import Foundation

// Golden driver for the checksum core. Compiled together with the unmodified native
// SeedSettings.swift, NameCharset.swift and GeneratedCharset.swift. Writes JSON with
// the inputs and the native outputs for named vectors, a seeded random set, clamp cases
// and results tables. Deterministic: same sources give the same file, byte for byte.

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

func hex8(_ v: UInt32) -> String { String(format: "%08X", v) }
func clockId(_ c: ClockSetting) -> String {
    switch c { case .midnight: "00:00"; case .onTheHour: "XX:00"; case .notOnTheHour: "XX:01-59" }
}

/// Everything needed to rebuild a SeedSettings, using stable ASCII identifiers.
struct Input {
    var name = ""
    var gender = Gender.boy
    var tid = 0, sid = 0
    var clock = ClockSetting.onTheHour
    var starter = Starter.treecko
    var zig = false, wurm = false, wing = false
    var textSpeed = TextSpeed.mid
    var sceneOn = true
    var style = BattleStyle.shift
    var sound = Sound.mono
    var button = ButtonMode.normal
    var frameType = 1
    var totalFrames = 0

    func settings() -> SeedSettings {
        var s = SeedSettings()
        s.name = name; s.gender = gender; s.trainerID = tid; s.secretID = sid
        s.clock = clock; s.starter = starter
        s.seenZigzagoon = zig; s.seenWurmple = wurm; s.seenWingull = wing
        s.textSpeed = textSpeed; s.battleSceneOn = sceneOn; s.battleStyle = style
        s.sound = sound; s.buttonMode = button; s.frameType = frameType
        s.playMinutes = totalFrames / 3600; s.playSeconds = totalFrames / 60 % 60; s.playFrames = totalFrames % 60
        return s
    }

    func json() -> [String: Any] {
        [
            "name": name, "gender": gender.rawValue, "tid": tid, "sid": sid,
            "clock": clockId(clock), "starter": starter.rawValue,
            "seenZigzagoon": zig, "seenWurmple": wurm, "seenWingull": wing,
            "textSpeed": textSpeed.rawValue, "battleScene": sceneOn ? "On" : "Off",
            "battleStyle": style.rawValue, "sound": sound.rawValue,
            "buttonMode": button.rawValue, "frameType": frameType, "totalFrames": totalFrames,
        ]
    }
}

func outputs(_ i: Input) -> [String: Any] {
    let s = i.settings()
    return [
        "checksum": SeedSettings.hex(s.checksum),
        "words": [
            "name": hex8(s.nameWord), "id": hex8(s.idWord), "secret": hex8(s.secretIDWord),
            "options": hex8(s.optionsWord), "starter": hex8(s.starter.word), "seen": hex8(s.seenWord),
            "clock": hex8(s.clock.word), "time": hex8(s.timeWord(totalFrames: s.playTimeFrames)),
        ],
    ]
}

func vector(_ name: String, _ i: Input) -> [String: Any] {
    ["label": name, "input": i.json(), "output": outputs(i)]
}

func results(_ label: String, _ i: Input, range: Int) -> [String: Any] {
    let rows = i.settings().results(range: range).map { r -> [String: Any] in
        ["frames": r.id, "time": r.time, "shift": r.shift, "checksum": r.checksum]
    }
    return ["label": label, "input": i.json(), "range": range, "rows": rows]
}

@main
struct Driver {
    static func main() throws {
        guard CommandLine.arguments.count == 2 else {
            FileHandle.standardError.write(Data("usage: checksum <output.json>\n".utf8)); exit(2)
        }
        let path = CommandLine.arguments[1]

        // Named vectors (the spec's reference values).
        var r = Input()
        r.name = "\u{FF3A}\u{FF3A}\u{FF3A}\u{FF27}\u{FF27}"      // ＺＺＺＧＧ
        r.tid = 17070; r.sid = 2128; r.clock = .onTheHour; r.starter = .mudkip; r.zig = true
        r.textSpeed = .fast; r.sceneOn = false; r.style = .set; r.sound = .stereo; r.button = .la; r.frameType = 2
        var r1 = r; r1.totalFrames = 8 * 3600 + 2 * 60 + 27       // 8m02s27f
        var r2 = r; r2.totalFrames = 8 * 3600 + 2 * 60 + 24       // 8m02s24f
        var jay = Input()
        jay.name = "\u{FF2A}\u{FF41}\u{FF59}"                       // Ｊａｙ
        jay.clock = .onTheHour; jay.starter = .treecko
        let named = [
            vector("R at 8m02s27f", r1), vector("R at 8m02s24f", r2), vector("Jay defaults at 0", jay),
        ]

        // Seeded random vectors over the whole input space.
        let chars = GeneratedCharset.entries.map { String($0.0) } + ["\u{3000}"]
        var rng = SplitMix64(state: 0x5EED_1234_ABCD_0001)
        var random: [[String: Any]] = []
        for k in 0..<600 {
            var i = Input()
            let len = rng.below(8)                                   // 0...7 characters
            i.name = (0..<len).map { _ in chars[rng.below(chars.count)] }.joined()
            i.gender = rng.bool() ? .girl : .boy
            switch k % 5 { case 0: i.tid = 0; case 1: i.tid = 65535; default: i.tid = rng.below(65536) }
            switch k % 7 { case 0: i.sid = 0; case 1: i.sid = 65535; default: i.sid = rng.below(65536) }
            i.clock = ClockSetting.allCases[rng.below(3)]
            i.starter = Starter.allCases[rng.below(3)]
            i.zig = rng.bool(); i.wurm = rng.bool(); i.wing = rng.bool()
            i.textSpeed = TextSpeed.allCases[rng.below(3)]
            i.sceneOn = rng.bool()
            i.style = BattleStyle.allCases[rng.below(2)]
            i.sound = Sound.allCases[rng.below(2)]
            i.button = ButtonMode.allCases[rng.below(3)]
            i.frameType = 1 + rng.below(20)
            switch k % 11 { case 0: i.totalFrames = 0; case 1: i.totalFrames = SeedSettings.maxFrames; default: i.totalFrames = rng.below(SeedSettings.maxFrames + 1) }
            random.append(vector("random \(k)", i))
        }

        // Out-of-range inputs: the native model clamps them. (Frame type to 1...20, IDs to 0...65535,
        // play-time fields to 0...59.) Raw values are recorded, so the port must clamp the same way.
        var clamp: [[String: Any]] = []
        for (tid, sid, ft) in [(-5, -1, 0), (70000, 99999, 25), (65536, 65535, -3), (0, 0, 21)] {
            var i = Input(); i.name = "\u{FF21}"; i.tid = tid; i.sid = sid; i.frameType = ft
            var obj = vector("clamp tid=\(tid) sid=\(sid) frameType=\(ft)", i)
            obj["input"] = i.json()
            clamp.append(obj)
        }
        // Play-time fields beyond 59 (minutes, seconds, frames) clamp to 59 each.
        var over = SeedSettings(); over.name = "\u{FF21}"; over.playMinutes = 80; over.playSeconds = 75; over.playFrames = 61
        clamp.append(["label": "play fields 80/75/61", "minutes": 80, "seconds": 75, "frames": 61,
                      "checksum": SeedSettings.hex(over.checksum), "totalFrames": over.playTimeFrames])

        // Name edge cases: invalid characters are dropped but still count toward the 7-character limit
        // (the native code takes the first 7 characters, then drops the invalid ones); more than 7 characters
        // are cut; a combining mark joins the previous character into one (invalid) character.
        var names: [[String: Any]] = []
        for n in ["", "\u{FF21}\u{FF22}\u{FF23}", "\u{FF21}X\u{FF22}", "ABC",
                  "\u{FF21}\u{FF22}\u{FF23}\u{FF24}\u{FF25}\u{FF26}\u{FF27}\u{FF28}",
                  "XXXXXXX\u{FF21}", "\u{1F600}\u{FF21}", "\u{FF21}\u{0301}\u{FF22}", "\u{3000}\u{FF21}",
                  "\u{FF21}\u{3000}\u{3000}"] {
            var i = Input(); i.name = n; i.tid = 1234; i.sid = 4321; i.totalFrames = 4000
            names.append(vector("name \(n.unicodeScalars.map { String($0.value, radix: 16) })", i))
        }

        // Results tables, including the clamped edges.
        var res: [[String: Any]] = []
        res.append(results("R around 8m02s27f, range 60", r1, range: 60))
        var edgeLow = r; edgeLow.totalFrames = 10
        res.append(results("R near 0, range 60 (clamps at 0)", edgeLow, range: 60))
        var edgeHigh = r; edgeHigh.totalFrames = SeedSettings.maxFrames - 5
        res.append(results("R near the maximum, range 60 (clamps at 215999)", edgeHigh, range: 60))
        res.append(results("Jay at 0, range 0", jay, range: 0))

        let doc: [String: Any] = [
            "about": "Generated by tools/golden/gen.sh from the native RSChecksumCore sources. Do not edit.",
            "maxFrames": SeedSettings.maxFrames,
            "named": named, "random": random, "clamp": clamp, "names": names, "results": res,
        ]
        let data = try JSONSerialization.data(withJSONObject: doc, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
        try data.write(to: URL(fileURLWithPath: path))
    }
}
