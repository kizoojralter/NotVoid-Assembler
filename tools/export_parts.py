"""Export every NotVoid ship part (Assets/VOID/Data/Parts) to site/data/parts.json.

Usage: python3 export_parts.py <Assets/VOID folder> <output parts.json>
Reads the part assets (stats, outline, decoration layers, special ability) and the Data
localization table (names, lore, special ability lines) in Korean, English, Japanese and Simplified Chinese.
"""
import glob, json, os, sys
import yaml
from loc import load as load_table

CATEGORY = {0: "body", 1: "head", 2: "wing", 3: "generator"}
GROUP = {"Bodies": "standard", "Heads": "standard", "Wings": "standard", "Generators": "standard",
         "Gang": "gang", "Guild": "guild", "Sets": "set", "Forge": "forge"}
ROLE = {0: "primary", 1: "secondary", 2: "fixed", 3: "tone0", 4: "tone1", 5: "tone2", 6: "tone3"}

# Ability class -> (special kind, text args from its rules)
P = lambda v: round(v * 100, 1)
SPECIALS = {
    "HeadGuardAbility": ("head_guard", lambda r: [P(r.get("RechargeLoss", .1)), P(r.get("HeadDamageCut", .3))]),
    "QuickReloadAbility": ("quick_reload", lambda r: [P(r.get("ReloadSpeedBonus", .7))]),
    "LongShotAbility": ("long_shot", lambda r: [P(r.get("RangeShare", .8)), P(r.get("DamageBonus", .25))]),
    "QuickRecoveryAbility": ("quick_recovery", lambda r: [P(1 - r.get("DischargeScale", .5))]),
    "TopSpeedEconomyAbility": ("top_speed_economy", lambda r: [P(r.get("WeaponCostCut", .3))]),
    "DashGuardAbility": ("dash_guard", lambda r: [r.get("Seconds", .4)]),
    "TwinSecondaryAbility": ("twin_secondary", lambda r: [r.get("Slots", 2)]),
    "ExtraKitAbility": ("extra_kit", lambda r: [r.get("Kits", 1)]),
    "EmergencyShieldAbility": ("emergency_shield", lambda r: [P(r.get("TriggerShare", .3)), P(r.get("ShieldShare", .7)), r.get("Seconds", 20)]),
    "CargoSpaceAbility": ("cargo_space", lambda r: [r.get("Capacity", 3)]),
    "WideRadarAbility": ("wide_radar", lambda r: [P(r.get("RadarBonus", .18))]),
    "BrakeTurnAbility": ("brake_turn", lambda r: []),
    "QuickBrakeAbility": ("quick_brake", lambda r: [P(r.get("BrakeTimeCut", .6))]),
    "DryDashAbility": ("dry_dash", lambda r: []),
    "DashCushionAbility": ("dash_cushion", lambda r: [r.get("AfterSeconds", .8), P(r.get("DamageCut", .3))]),
    "CrashGuardAbility": ("crash_guard", lambda r: [P(r.get("CrashCut", .35))]),
    "PrimaryDrainAbility": ("primary_drain", lambda r: [P(r.get("Share", .25))]),
    "FocusedPrimaryAbility": ("focused_primary", lambda r: [P(r.get("RadiusCut", .25)), P(r.get("DamageBonus", .3))]),
    "SteadfastAbility": ("steadfast", lambda r: []),
    "AutoReflectAbility": ("auto_reflect", lambda r: [r.get("Cooldown", .3)]),
    "KitOverdriveAbility": ("kit_overdrive", lambda r: [r.get("Seconds", 4)]),
}


def num(v):
    """A number as the game's text shows it: no trailing .0."""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v)


def fill(text, args):
    for i, a in enumerate(args):
        text = text.replace("{%d}" % i, num(a))
    return text


def unity_yaml(path):
    text = open(path, encoding="utf-8").read().split("\n", 3)[3]
    return yaml.safe_load(text)["MonoBehaviour"]


def color_hex(c):
    if not c:
        return None
    return "#%02x%02x%02x" % tuple(max(0, min(255, round(c[k] * 255))) for k in ("r", "g", "b"))


def pts(points, xk="X", yk="Y"):
    return [[round(float(p[xk]), 4), round(float(p[yk]), 4)] for p in (points or [])]


def layer(l):
    out = {
        "kind": "line" if l.get("kind") == 1 else "fill",
        "role": ROLE.get(l.get("role", 0), "primary"),
        "bright": l.get("brightness", 0),
        "opacity": l.get("opacity", 1),
        "lineWidth": l.get("lineWidth", 1),
        "closed": bool(l.get("closed", 0)),
        "lineAuto": bool(l.get("lineAuto", 1)),
        "height": l.get("height", 2),
        "outline": bool(l.get("outline", 1)),
        "mirror": bool(l.get("mirror", 0)),
        "axis": "v" if l.get("mirrorAxis", 0) == 1 else "h",
        "join": ["auto", "join", "separate"][l.get("mirrorJoin", 0)],
        "turns": l.get("turns", 1),
        "surface": l.get("surface", 0),
    }
    if l.get("role", 0) == 2:
        out["fixed"] = color_hex(l.get("fixedColor"))
    if l.get("circle"):
        c = l.get("center") or {"x": 0, "y": 0}
        out["circle"] = {"cx": c["x"], "cy": c["y"], "r": l.get("radius", 4), "seg": l.get("segments", 32)}
    else:
        out["points"] = pts(l.get("points"), "x", "y")
    return out


def main(root, target):
    tables = os.path.join(root, "Localization", "Tables", "Data")
    files = {"ko": "ko", "en": "en", "ja": "ja", "zh": "zh-Hans"}
    text = {lang: load_table(os.path.join(tables, "Data Shared Data.asset"), os.path.join(tables, f"Data_{f}.asset"))
            for lang, f in files.items() if os.path.exists(os.path.join(tables, f"Data_{f}.asset"))}
    # Japanese and Chinese tables may be partial: fall back to English for missing keys.
    for lang in ("ja", "zh"):
        if lang in text:
            extra = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "extra_text.json"), encoding="utf-8")).get(lang, {})
            text[lang] = {**text["en"], **extra, **{k: v for k, v in text[lang].items() if v}}
    parts = []
    for path in sorted(glob.glob(os.path.join(root, "Data", "Parts", "*", "*.asset"))):
        m = unity_yaml(path)
        cat = CATEGORY[m["category"]]
        p = m["part"]
        pid = p["Id"]
        entry = {
            "id": pid,
            "code": str(p.get("Code", "")),
            "cat": cat,
            "group": GROUP.get(os.path.basename(os.path.dirname(path)), "standard"),
            "name": {lang: text[lang].get(f"part.{pid}.name", pid) for lang in text},
            "lore": {lang: text[lang].get(f"part.{pid}.lore", "") for lang in text},
            "stats": {
                "mass": p.get("Mass", 0), "durability": p.get("Durability", 0),
                "physical": p.get("PhysicalDefense", 0), "elemental": p.get("ElementalDefense", 0),
                "equipmentCapacity": p.get("EquipmentCapacity", 0), "generatorBonus": p.get("GeneratorBonusPercent", 0),
                "rangePercent": p.get("RangePercent", 0), "attackRatePercent": p.get("AttackRatePercent", 0),
                "speedPercent": p.get("SpeedPercent", 0), "turnPercent": p.get("TurnPercent", 0),
                "massCapacity": p.get("MassCapacity", 0), "energyCapacity": p.get("EnergyCapacity", 0),
                "rechargePercent": p.get("RechargePercent", 0), "dashDistance": p.get("DashDistance", 0),
                "dashCooldown": p.get("DashCooldown", 0),
            },
            "layers": [layer(l) for l in (m.get("decorLayers") or [])],
        }
        if cat == "body":
            b = m["bodyShape"]
            entry["shape"] = {"points": pts(b.get("Points")), "headX": b.get("HeadOriginX", 0),
                              "wingX": b.get("WingOriginX", 0), "wingY": b.get("WingOriginY", 0),
                              "engineX": b.get("EngineX", 0), "mirror": bool(b.get("Mirror", 1))}
        elif cat in ("head", "wing"):
            s = m["shape"]
            entry["shape"] = {"points": pts(s.get("Points")), "anchorX": s.get("AnchorX", 0),
                              "anchorY": s.get("AnchorY", 0), "mirror": bool(s.get("Mirror", 1))}
        # Special ability (managed reference)
        refs = (m.get("references") or {}).get("RefIds") or []
        for r in refs:
            cls = (r.get("type") or {}).get("class")
            if cls in SPECIALS:
                kind, args = SPECIALS[cls]
                rules = (r.get("data") or {}).get("rules") or {}
                a = args(rules)
                entry["special"] = {"kind": kind, "rules": rules,
                                    "text": {lang: fill(text[lang].get(f"part_special.{kind}", ""), a) for lang in text}}
            elif cls == "RamAbility":
                entry["special"] = {"kind": "ram", "rules": (r.get("data") or {}).get("rules") or {}}
        parts.append(entry)
    order = {"standard": 0, "set": 1, "gang": 2, "guild": 3, "forge": 4}
    parts.sort(key=lambda e: (e["cat"], order[e["group"]], e["id"]))
    flight = unity_yaml(os.path.join(root, "Data", "GameSettings.asset"))["settings"]["Flight"]
    style = unity_yaml(os.path.join(root, "Data", "Ship", "ShipPaintStyle.asset"))
    palette = [{"id": s["id"], "hex": color_hex(s["color"]),
                "name": {lang: text[lang].get(f"swatch.{s['id']}.name", s["id"]) for lang in text}}
               for s in style["palette"]]
    data = {
        "version": 1,
        "palette": palette,
        "paletteRows": style.get("paletteRows", 4),
        "defaults": {"primary": color_hex(style["body"]["primary"]), "secondary": color_hex(style["body"]["secondary"])},
        "flight": {"speed": flight["Speed"], "turn": flight["Turn"], "recharge": flight["Recharge"]},
        "parts": parts,
    }
    os.makedirs(os.path.dirname(target), exist_ok=True)
    json.dump(data, open(target, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    by = {}
    for e in parts:
        by[e["cat"]] = by.get(e["cat"], 0) + 1
    print("wrote", target, by, os.path.getsize(target), "bytes")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
