// Texts of the field guide. It explains rules without stating tunable numbers. The guide renders
// `sections` in order, so a new topic is one more entry in both languages.

export type GuideSection = {
  title: string;
  paragraphs?: string[];
  steps?: string[];
  terms?: { term: string; text: string }[];
};

type GuideTexts = { sections: GuideSection[] };

const en: GuideTexts = {
  sections: [
    {
      title: "How to play",
      paragraphs: [
        "Hold the Town Hall until the last raid is over. By day your workers gather wood and you build. When the day ends, raiders come in through the gates at the edges of the map.",
      ],
      steps: [
        "Build a Sawmill near trees. It is your source of wood.",
        "Build an Arrow tower between a gate and the Town Hall.",
        "Keep adding towers and upgrades. Each raid brings different raiders.",
      ],
    },
    {
      title: "Controls",
      terms: [
        {
          term: "Build",
          text: "Choose a building, then a tile. Cancel or Escape stops placing. You can also set the tile with X and Z, or with the arrows on a phone.",
        },
        { term: "Look around", text: "Drag to turn the view. Scroll or pinch to zoom." },
        {
          term: "Inspect and upgrade",
          text: "Click or tap a tile to see what is on it. Select a tower to upgrade it.",
        },
        {
          term: "Pause",
          text: "Stops time, by button or with the P key. You can turn the map and inspect tiles. Orders wait until you go on.",
        },
        {
          term: "Start raid now",
          text: "Calls the next raid early. You do not have to: raids also come on their own.",
        },
        {
          term: "Take a break",
          text: "Time stands still in the menu. The game saves itself in this browser.",
        },
      ],
    },
    {
      title: "Forests, sawmills, and storage",
      paragraphs: [
        "Workers walk to a forest, cut wood and carry it to a Sawmill, however far away it is. From there they carry it to the Town Hall or a Storage house. Only wood that has arrived there can be spent, so short ways pay off.",
        "A forest that is used up grows back completely after a while. When storage is full, workers cannot unload there: spend wood or build a Storage house.",
      ],
    },
    {
      title: "Workers and construction",
      paragraphs: [
        "Workers do their jobs on their own. A new tower is a building site until they have carried enough wood to it, and it does not shoot before that. Other buildings are ready at once. During a raid all work stops, so finish towers by day. If storage is full, workers carry their wood straight to a building site.",
        "Raiders damage a Storage house while they loot it, and the Town Hall when they find nothing to steal. Workers repair by day: they fetch wood and work it in bit by bit. Select a building to repair it first, after building work, or last. A destroyed building is gone, but its wood stays on the ground.",
      ],
    },
    {
      title: "Defenses",
      paragraphs: [
        "Arrow towers shoot fast at raiders close by and are best against light raiders. Cannon towers shoot slowly, reach farther and are best against armored raiders. The line above the battlefield says who comes next. Buildings block the way, so you can lead raiders along your towers, but one way through must stay open for raiders and workers.",
      ],
    },
    {
      title: "Ammunition",
      paragraphs: [
        "Some scenarios have the Precision tower. Its rare, heavy shots are made for elites and warlords, but it only shoots what it holds. Workers bring wood to a Workshop, make ammunition there and carry it to each tower by hand. Fill the towers by day: nobody brings anything during a raid.",
      ],
    },
    {
      title: "New land",
      paragraphs: [
        "Some scenarios have land beyond the home map. Select a tile there and send a worker to explore it. Then build an Outpost: once workers have carried its wood there, the land is yours, with rich forests, but raiders also come from further out and on more ways.",
        "Raiders loot an Outpost that holds wood, and damage it. If it falls, the land is lost: everything built there stays, but stands idle until you build a new Outpost.",
      ],
    },
    {
      title: "Tower crews",
      paragraphs: [
        "A Siege tower hits whole groups, but it needs workers inside. Select the tower and send a crew. They walk there, stay day and night, and are safe inside, but they gather, build and repair nothing until you release them. Send them before the raid: during a raid nobody leaves their shelter.",
      ],
    },
    {
      title: "Roads and gates",
      paragraphs: [
        "Everyone walks faster on a road: workers with their wood, but also raiders on their way in and out. All of them choose the quickest way, not the shortest.",
        "A finished gate is open. Close it by day or while workers take shelter, and the coming raid has to go around. During a raid gates stay as they are. A gate does not close if that would leave raiders or workers without any way.",
      ],
    },
    {
      title: "Raiders",
      paragraphs: [
        "Raiders go to the nearest Storage house or Town Hall that holds wood, fill their bags and run for a gate. Stop them on the way and they drop the wood; workers bring it back by day. What leaves through a gate is lost. When there is no stored wood left, they attack the Town Hall. The game is lost when its health reaches zero.",
      ],
    },
    {
      title: "Winning, goals and new scenarios",
      paragraphs: [
        "You win a scenario when the Town Hall still stands after its last raid. That opens the next scenario in the main menu. Every scenario starts afresh: nothing you built comes along.",
        "Optional goals stand at the edge of the battlefield. You do not need them to win. After a victory you can go on with the same settlement: the raids then grow without end, and your victory stays yours whatever happens.",
      ],
    },
    {
      title: "Houses",
      paragraphs: [
        "Houses bring more workers, and workers shelter in the nearest one during raids. Houses unlock after you have held off a number of raids; the House button shows how many.",
      ],
    },
    {
      title: "Deterministic simulation",
      paragraphs: [
        "For the curious: the same start and the same moves always lead to the same game. A saved game is stored as your moves and played again when you resume. The seed and checksum below the game identify a run.",
      ],
    },
  ],
};

const de: GuideTexts = {
  sections: [
    {
      title: "So wird gespielt",
      paragraphs: [
        "Halte das Rathaus, bis der letzte Überfall vorbei ist. Am Tag holen deine Arbeiter Holz und du baust. Wenn der Tag endet, kommen Plünderer durch die Eingänge am Kartenrand.",
      ],
      steps: [
        "Baue ein Sägewerk bei Bäumen. Daher kommt dein Holz.",
        "Baue einen Bogenturm zwischen einem Eingang und dem Rathaus.",
        "Baue weitere Türme und baue sie aus. Jeder Überfall bringt andere Plünderer.",
      ],
    },
    {
      title: "Steuerung",
      terms: [
        {
          term: "Bauen",
          text: "Wähle ein Gebäude, dann ein Feld. Abbrechen oder Escape beendet das Bauen. Du kannst das Feld auch mit X und Z angeben oder auf dem Handy mit den Pfeilen.",
        },
        {
          term: "Umsehen",
          text: "Ziehen dreht die Ansicht. Mausrad oder zwei Finger zoomen.",
        },
        {
          term: "Ansehen und ausbauen",
          text: "Klicke oder tippe auf ein Feld, um zu sehen, was dort steht. Wähle einen Turm aus, um ihn auszubauen.",
        },
        {
          term: "Pause",
          text: "Hält die Zeit an, mit dem Knopf oder der Taste P. Du kannst die Karte drehen und Felder ansehen. Befehle warten, bis es weitergeht.",
        },
        {
          term: "Überfall jetzt starten",
          text: "Ruft den nächsten Überfall früher. Das musst du nicht: Überfälle kommen auch von selbst.",
        },
        {
          term: "Unterbrechen",
          text: "Im Menü steht die Zeit still. Das Spiel speichert von selbst in diesem Browser.",
        },
      ],
    },
    {
      title: "Wälder, Sägewerke und Lager",
      paragraphs: [
        "Arbeiter gehen in einen Wald, schlagen Holz und tragen es zu einem Sägewerk, egal wie weit es weg ist. Von dort bringen sie es ins Rathaus oder in ein Lagerhaus. Erst dort kannst du es ausgeben, kurze Wege lohnen sich also.",
        "Ein leerer Wald wächst nach einer Weile vollständig nach. Ist das Lager voll, können Arbeiter dort nicht abladen: Gib Holz aus oder baue ein Lagerhaus.",
      ],
    },
    {
      title: "Arbeiter und Baustellen",
      paragraphs: [
        "Arbeiter erledigen ihre Aufgaben von selbst. Ein neuer Turm ist eine Baustelle, bis sie genug Holz dorthin getragen haben, und schießt vorher nicht. Andere Gebäude sind sofort fertig. Während eines Überfalls ruht die Arbeit, stelle Türme also am Tag fertig. Ist das Lager voll, tragen Arbeiter ihr Holz direkt zu einer Baustelle.",
        "Plünderer beschädigen ein Lagerhaus, während sie es ausräumen, und das Rathaus, wenn sie nichts zu stehlen finden. Arbeiter reparieren am Tag: Sie holen Holz und verbauen es Stück für Stück. Wähle ein Gebäude aus, um es zuerst, nach dem Bauen oder zuletzt zu reparieren. Ein zerstörtes Gebäude ist weg, sein Holz bleibt aber liegen.",
      ],
    },
    {
      title: "Verteidigung",
      paragraphs: [
        "Bogentürme schießen schnell auf Plünderer in der Nähe und sind gut gegen leichte. Kanonentürme schießen langsam, reichen weiter und sind gut gegen gepanzerte. Die Zeile über dem Spielfeld sagt, wer als Nächstes kommt. Gebäude versperren den Weg, so kannst du Plünderer an deinen Türmen entlangführen. Ein Weg muss aber für Plünderer und Arbeiter offen bleiben.",
      ],
    },
    {
      title: "Munition",
      paragraphs: [
        "In manchen Szenarien gibt es den Präzisionsturm. Seine seltenen, schweren Schüsse sind für Elite und Kriegsherren gemacht, aber er verschießt nur, was er hat. Arbeiter bringen Holz in eine Werkstatt, machen dort Munition und tragen sie zu jedem Turm. Fülle die Türme am Tag: Während eines Überfalls bringt niemand etwas.",
      ],
    },
    {
      title: "Neues Land",
      paragraphs: [
        "In manchen Szenarien gibt es Land jenseits der Heimatkarte. Wähle dort ein Feld aus und schicke einen Arbeiter zum Erkunden. Baue dann einen Außenposten: Haben Arbeiter sein Holz dorthin getragen, gehört das Land dir, mit reichen Wäldern. Plünderer kommen dann aber auch von weiter außen und auf mehr Wegen.",
        "Plünderer räumen einen Außenposten aus, in dem Holz liegt, und beschädigen ihn. Fällt er, ist das Land verloren: Alles dort bleibt stehen, steht aber still, bis du einen neuen Außenposten baust.",
      ],
    },
    {
      title: "Turmmannschaften",
      paragraphs: [
        "Ein Belagerungsturm trifft ganze Gruppen, braucht aber Arbeiter im Innern. Wähle den Turm aus und schicke eine Mannschaft. Sie geht hin, bleibt Tag und Nacht und ist dort sicher, sammelt, baut und repariert aber nichts, bis du sie entlässt. Schicke sie vor dem Überfall: Währenddessen verlässt niemand seine Deckung.",
      ],
    },
    {
      title: "Straßen und Tore",
      paragraphs: [
        "Auf Straßen laufen alle schneller: Arbeiter mit ihrem Holz, aber auch Plünderer auf dem Hin- und Rückweg. Alle nehmen den schnellsten Weg, nicht den kürzesten.",
        "Ein fertiges Tor ist offen. Schließe es am Tag oder während die Arbeiter in Deckung gehen, dann muss der nächste Überfall außen herum. Während eines Überfalls bleiben Tore, wie sie sind. Ein Tor schließt nicht, wenn danach kein Weg für Plünderer oder Arbeiter übrig wäre.",
      ],
    },
    {
      title: "Plünderer",
      paragraphs: [
        "Plünderer gehen zum nächsten Lagerhaus oder Rathaus, in dem Holz liegt, füllen ihre Säcke und laufen zu einem Eingang. Hältst du sie unterwegs auf, lassen sie das Holz fallen, und Arbeiter holen es am Tag zurück. Was durch einen Eingang verschwindet, ist verloren. Ist kein gelagertes Holz mehr da, greifen sie das Rathaus an. Hat es keine Gesundheit mehr, ist das Spiel verloren.",
      ],
    },
    {
      title: "Sieg, Zusatzziele und neue Szenarien",
      paragraphs: [
        "Du gewinnst ein Szenario, wenn das Rathaus nach dem letzten Überfall noch steht. Das öffnet das nächste Szenario im Hauptmenü. Jedes Szenario beginnt von vorn: Nichts, was du gebaut hast, kommt mit.",
        "Zusatzziele stehen am Rand des Spielfelds. Zum Gewinnen brauchst du sie nicht. Nach einem Sieg kannst du mit derselben Siedlung weiterspielen: Die Überfälle wachsen dann ohne Ende, und der Sieg bleibt dir, was auch passiert.",
      ],
    },
    {
      title: "Wohnhäuser",
      paragraphs: [
        "Wohnhäuser bringen mehr Arbeiter, und bei Überfällen gehen Arbeiter im nächsten in Deckung. Du bekommst Wohnhäuser nach einigen abgewehrten Überfällen; der Knopf zeigt, nach wie vielen.",
      ],
    },
    {
      title: "Berechenbare Simulation",
      paragraphs: [
        "Für Neugierige: Derselbe Anfang und dieselben Züge führen immer zum selben Spiel. Ein Spielstand besteht aus deinen Zügen und wird beim Fortsetzen nachgespielt. Startwert und Prüfsumme unter dem Spiel kennzeichnen einen Durchgang.",
      ],
    },
  ],
};

export const guideTexts = { en, de };
