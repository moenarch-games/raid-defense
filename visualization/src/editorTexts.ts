// Texts of the scenario editor. Building and raider names come from `play`.

const en = {
  actions: {
    addGroup: "+ Add raider group",
    addWave: "+ Add wave",
    duplicate: "Duplicate",
    remove: "Remove",
    removeGroup: "Remove group {{number}}",
  },
  intro:
    "Set up your next new game: who comes in each raid, how strong raiders and towers are, and how much wood there is. Leave everything as it is for the standard game.",
  saveNote:
    "These changes affect the next new game only. The current save keeps its recorded scenario.",
  tabs: {
    label: "Scenario editor sections",
    towers: "Towers",
    units: "Units",
    waves: "Waves",
    world: "World",
  },
  tower: {
    against: {
      armored: "Damage to armored (%)",
      heavy: "Damage to heavy armor (%)",
      light: "Damage to light (%)",
    },
    ammunition: "Magazine (0: needs no ammunition)",
    buildCost: "Build cost",
    cooldown: "Cooldown ticks",
    crew: "Crew (0: needs none)",
    damage: "Damage",
    description: "Price and strength of this tower at each level.",
    finalLevel: "Final level",
    kinds: "Tower archetype",
    level: "Level {{level}}",
    maxHealth: "Maximum health",
    maxLevel: "Maximum level",
    projectileSpeed: "Projectile speed",
    range: "Range (milli)",
    rules: "Tower rules",
    rulesDescription:
      "Shared tower durability and the active level count are part of the scenario.",
    splash: "Blast radius (milli, 0: one target)",
    unlock: "Unlocks after waves",
    upgradeCost: "Upgrade cost",
  },
  unit: {
    armor: "Armor",
    damage: "Damage",
    description: "These values are used directly whenever this unit appears in a configured wave.",
    health: "Health",
    speed: "Speed (milli)",
    woodStolen: "Wood stolen",
  },
  wave: {
    count: "Count",
    list: "Configured waves",
    name: "Wave {{number}}",
    raiders_one: "{{count}} raider",
    raiders_other: "{{count}} raiders",
    raidersInWave: "Raiders in this wave",
    type: "Raider type",
  },
  world: {
    automaticRaids: {
      label: "Automatic raids",
      text: "When disabled, each configured wave must be started manually.",
    },
    cycle: {
      label: "Day and raid cycle",
      text: "Configure the exact cycle lengths and the two binary raid behaviors separately.",
    },
    dayLength: {
      label: "Day length (ticks)",
      text: "Peaceful build-up ticks before an automatic raid begins.",
    },
    forestTiles: {
      label: "Forest tiles",
      text: "Exact number of renewable forest tiles seeded into the world.",
    },
    forestWood: {
      label: "Wood per forest tile",
      text: "Initial wood stock available on each forest tile.",
    },
    houseUnlock: {
      label: "Houses after waves",
      text: "Completed waves before Houses can be built.",
    },
    pauseEconomy: {
      label: "Pause economy during raids",
      text: "When disabled, production and logistics continue during combat.",
    },
    rally: {
      label: "Raid rally (ticks)",
      text: "Preparation ticks between starting a configured wave and active combat.",
    },
    regrowth: {
      label: "Forest regrowth",
      text: "Control the amount and cadence directly instead of choosing a slow/standard/fast preset.",
    },
    regrowthAmount: {
      label: "Regrowth amount",
      text: "Wood restored to a depleted forest when one regrowth cycle completes.",
    },
    regrowthInterval: {
      label: "Regrowth interval (ticks)",
      text: "Simulation ticks between forest regrowth cycles.",
    },
    roster: {
      label: "Buildings",
      text: "What the player can build in this scenario.",
    },
    sawmill: {
      label: "Sawmill and forestry",
      text: "Set the concrete production batch, work cadence, and local buffering capacity.",
    },
    sawmillCapacity: {
      label: "Sawmill local capacity",
      text: "Maximum wood buffered locally at a sawmill before logistics move it.",
    },
    sawmillInterval: {
      label: "Work interval (ticks)",
      text: "Ticks a worker spends gathering one sawmill batch.",
    },
    sawmillOutput: {
      label: "Sawmill output",
      text: "Wood produced by one completed forestry work cycle.",
    },
    spawnInterval: {
      label: "Time between raiders (ticks)",
      text: "Small values bring raiders in packed groups.",
    },
    start: {
      label: "Starting resources and forest",
      text: "Set the actual starting reserve and seeded forest quantities used by the simulation.",
    },
    startingPeople: {
      label: "Workers at the start",
      text: "People who live in the Town Hall when the scenario begins.",
    },
    startingWood: {
      label: "Starting wood",
      text: "Wood stored in the Town Hall when the scenario begins.",
    },
  },
};

const de: typeof en = {
  actions: {
    addGroup: "+ Gruppe hinzufügen",
    addWave: "+ Welle hinzufügen",
    duplicate: "Verdoppeln",
    remove: "Entfernen",
    removeGroup: "Gruppe {{number}} entfernen",
  },
  intro:
    "Richte dein nächstes neues Spiel ein: wer bei jedem Überfall kommt, wie stark Plünderer und Türme sind und wie viel Holz es gibt. Für das normale Spiel lässt du alles, wie es ist.",
  saveNote:
    "Diese Änderungen gelten erst für das nächste neue Spiel. Der jetzige Spielstand behält sein Szenario.",
  tabs: {
    label: "Bereiche des Szenarioeditors",
    towers: "Türme",
    units: "Plünderer",
    waves: "Wellen",
    world: "Welt",
  },
  tower: {
    against: {
      armored: "Schaden an Gepanzerten (%)",
      heavy: "Schaden an schwer Gepanzerten (%)",
      light: "Schaden an Leichten (%)",
    },
    ammunition: "Magazin (0: braucht keine Munition)",
    buildCost: "Baukosten",
    cooldown: "Nachladezeit (Ticks)",
    crew: "Mannschaft (0: braucht keine)",
    damage: "Schaden",
    description: "Preis und Stärke dieses Turms auf jeder Stufe.",
    finalLevel: "Letzte Stufe",
    kinds: "Turmart",
    level: "Stufe {{level}}",
    maxHealth: "Höchste Gesundheit",
    maxLevel: "Höchste Stufe",
    projectileSpeed: "Geschosstempo",
    range: "Reichweite (Tausendstel Feld)",
    rules: "Regeln für Türme",
    rulesDescription: "Haltbarkeit und Zahl der Stufen gelten für alle Türme des Szenarios.",
    splash: "Wirkungskreis (Tausendstel Feld, 0: ein Ziel)",
    unlock: "Verfügbar nach Wellen",
    upgradeCost: "Ausbaukosten",
  },
  unit: {
    armor: "Rüstung",
    damage: "Schaden",
    description: "Diese Werte gelten, sobald dieser Plünderer in einer Welle vorkommt.",
    health: "Gesundheit",
    speed: "Tempo (Tausendstel Feld)",
    woodStolen: "Gestohlenes Holz",
  },
  wave: {
    count: "Anzahl",
    list: "Eingerichtete Wellen",
    name: "Welle {{number}}",
    raiders_one: "{{count}} Plünderer",
    raiders_other: "{{count}} Plünderer",
    raidersInWave: "Plünderer in dieser Welle",
    type: "Art",
  },
  world: {
    automaticRaids: {
      label: "Überfälle von selbst",
      text: "Wenn aus, musst du jede Welle selbst starten.",
    },
    cycle: {
      label: "Tag und Überfall",
      text: "Lege fest, wie lange Tag und Alarm dauern und wie sich Überfälle verhalten.",
    },
    dayLength: {
      label: "Tageslänge (Ticks)",
      text: "Friedliche Ticks, bevor ein Überfall von selbst beginnt.",
    },
    forestTiles: {
      label: "Waldfelder",
      text: "Wie viele nachwachsende Waldfelder auf der Karte verteilt werden.",
    },
    forestWood: {
      label: "Holz je Waldfeld",
      text: "Holz, das jedes Waldfeld zu Beginn hat.",
    },
    houseUnlock: {
      label: "Wohnhäuser nach Wellen",
      text: "Abgewehrte Wellen, bevor Wohnhäuser gebaut werden können.",
    },
    pauseEconomy: {
      label: "Arbeit ruht bei Überfällen",
      text: "Wenn aus, wird auch während des Kampfes gearbeitet.",
    },
    rally: {
      label: "Alarm (Ticks)",
      text: "Ticks zwischen dem Ausrufen einer Welle und dem Kampf.",
    },
    regrowth: {
      label: "Nachwachsen der Wälder",
      text: "Lege Menge und Abstand genau fest.",
    },
    regrowthAmount: {
      label: "Nachwachsende Menge",
      text: "Holz, das ein leerer Wald in jedem Abschnitt zurückbekommt.",
    },
    regrowthInterval: {
      label: "Abstand (Ticks)",
      text: "Ticks zwischen zwei Abschnitten des Nachwachsens.",
    },
    roster: {
      label: "Gebäude",
      text: "Was in diesem Szenario gebaut werden kann.",
    },
    sawmill: {
      label: "Sägewerk und Waldarbeit",
      text: "Lege Menge, Arbeitszeit und Zwischenlager fest.",
    },
    sawmillCapacity: {
      label: "Zwischenlager im Sägewerk",
      text: "So viel Holz passt in ein Sägewerk, bis es jemand abholt.",
    },
    sawmillInterval: {
      label: "Arbeitszeit (Ticks)",
      text: "Ticks, die ein Arbeiter für eine Ladung braucht.",
    },
    sawmillOutput: {
      label: "Ladung",
      text: "Holz, das ein Arbeitsgang im Wald bringt.",
    },
    spawnInterval: {
      label: "Abstand zwischen Plünderern (Ticks)",
      text: "Kleine Werte bringen Plünderer in dichten Gruppen.",
    },
    start: {
      label: "Vorrat und Wald zu Beginn",
      text: "Lege den Anfangsvorrat und die Menge an Wald fest.",
    },
    startingPeople: {
      label: "Arbeiter zu Beginn",
      text: "Leute, die am Anfang im Rathaus wohnen.",
    },
    startingWood: {
      label: "Holz zu Beginn",
      text: "Holz, das am Anfang im Rathaus liegt.",
    },
  },
};

export const editorTexts = { en, de };
