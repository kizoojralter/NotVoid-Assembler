// Ship stats from hull parts, following the game's ShipStats.Calculate (no weapons, no modules, no forging).

export const STAT_KEYS = [
  "mass", "equipment", "hp", "physical", "elemental", "speed", "turn",
  "energy", "recharge", "dashDistance", "dashCooldown", "range", "attackRate",
];

// Rows shown in the stats panel, by group. lower = lower is better. unit: format key in i18n.
export const STAT_ROWS = [
  { group: "load", rows: [
    { key: "mass", lower: true, limit: "capacity" },
    { key: "equipment", lower: true, limit: "equipmentCap" },
  ] },
  { group: "hull", rows: [
    { key: "hp" }, { key: "physical" }, { key: "elemental" }, { key: "speed" }, { key: "turn" },
    { key: "dashDistance" }, { key: "dashCooldown", lower: true },
  ] },
  { group: "energy", rows: [{ key: "energy" }, { key: "recharge" }] },
  { group: "weapon", rows: [{ key: "range" }, { key: "attackRate" }] },
];

const ZERO = { mass: 0, durability: 0, physical: 0, elemental: 0, equipmentCapacity: 0, generatorBonus: 0, rangePercent: 0,
  attackRatePercent: 0, speedPercent: 0, turnPercent: 0, massCapacity: 0, energyCapacity: 0, rechargePercent: 0,
  dashDistance: 0, dashCooldown: 0 };

export function calculate(build, flight) {
  const s = (p) => (p ? p.stats : ZERO);
  const body = s(build.body), head = s(build.head), wing = s(build.wing), gen = s(build.generator);
  const out = {
    mass: body.mass + head.mass + wing.mass + gen.mass,
    capacity: wing.massCapacity,
    equipment: gen.mass,
    equipmentCap: body.equipmentCapacity,
    hp: body.durability + head.durability + wing.durability,
    physical: body.physical + head.physical + wing.physical,
    elemental: body.elemental + head.elemental + wing.elemental,
    speed: (flight.speed * wing.speedPercent) / 100,
    turn: (flight.turn * wing.turnPercent) / 100,
    energy: gen.energyCapacity,
    dashDistance: gen.dashDistance,
    dashCooldown: gen.dashCooldown,
    recharge: (((flight.recharge * gen.rechargePercent) / 100) * body.generatorBonus) / 100,
    range: head.rangePercent,
    attackRate: head.attackRatePercent,
  };
  // Part specials that change a shown stat (PartSpecials.Apply).
  for (const p of [build.body, build.head, build.wing]) {
    const sp = p && p.special;
    if (sp && sp.kind === "head_guard") out.recharge *= Math.max(0, 1 - (sp.rules.RechargeLoss ?? 0.1));
  }
  out.overweight = out.mass > out.capacity + 1e-9;
  out.overEquipment = out.equipment > out.equipmentCap + 1e-9;
  return out;
}

/** The highest value each stat reaches over every combination of parts (bar scale). */
export function maxima(parts, flight) {
  const by = (cat) => parts.filter((p) => p.cat === cat);
  const bodies = by("body"), heads = by("head"), wings = by("wing"), gens = by("generator");
  const max = Object.fromEntries(STAT_KEYS.map((k) => [k, 0]));
  max.capacity = 0;
  max.equipmentCap = 0;
  for (const body of bodies) for (const head of heads) for (const wing of wings) for (const generator of gens) {
    const s = calculate({ body, head, wing, generator }, flight);
    for (const k of Object.keys(max)) if (s[k] > max[k]) max[k] = s[k];
  }
  max.mass = Math.max(max.mass, max.capacity);
  max.equipment = Math.max(max.equipment, max.equipmentCap);
  return max;
}

/** Numbers as the game shows them: at most two decimals, grouped thousands. */
export function fmt(v, lang) {
  if (v === null || v === undefined || Number.isNaN(v)) return "-";
  const r = Math.round(v * 100) / 100;
  return r.toLocaleString({ ko: "ko-KR", ja: "ja-JP", zh: "zh-CN" }[lang] || "en-US", { maximumFractionDigits: 2 });
}
