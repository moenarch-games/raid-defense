import type { TranslationResources } from "@moritzbrantner/i18n";
import { editorTexts } from "./editorTexts";
import { playTexts } from "./gameTexts";

export const supportedLocales = ["en", "de"] as const;
export type AppLocale = (typeof supportedLocales)[number];

export const translations = {
  en: {
    editor: editorTexts.en,
    game: {
      continueEndless: "Go on with endless raids",
      defeat: {
        body: "Raiders broke in and destroyed it. They attack the Town Hall when there is no stored wood left for them to steal.",
        title: "The Town Hall has fallen",
      },
      endlessOver: {
        body: "It fell to the endless raids. The scenario stays won.",
        title: "The Town Hall has fallen in the end",
      },
      keepWatching: "Look at the settlement",
      loading: "Loading the game…",
      menu: "Menu",
      newGame: "New game",
      openedScenario: "The scenario “{{scenario}}” is open now. You find it in the main menu.",
      outcomeRaids_one: "You held off {{count}} raid.",
      outcomeRaids_other: "You held off {{count}} raids.",
      toMenu: "Main menu",
      victory: {
        body: "That was the last raid of this scenario, and the Town Hall is still standing.",
        title: "You held the settlement",
      },
      view: {
        failedBody: "The 3D view stopped working. The game is paused. Reload the page and choose Resume to go on.",
        failedTitle: "The battlefield cannot be drawn",
        lostBody: "The browser took the graphics memory away. The game is paused and goes on as soon as the view is back. If it stays like this, reload the page and choose Resume.",
        lostTitle: "The 3D view was interrupted",
      },
    },
    guide: {
      close: "Close",
      closeLabel: "Close field guide",
      paused: "The game is paused while you read.",
      title: "Raid Defense field guide",
    },
    menu: {
      cancel: "Cancel",
      description:
        "Your workers gather wood. Spend it on towers, and keep raiders away from your stores and the Town Hall. Raids come at the end of every day.",
      howToPlay: "How to play",
      kicker: "Settlement defense game",
      newGame: "New game",
      replaceAndStart: "Replace and start",
      replaceWarning: "Starting a new game replaces the current saved run.",
      noSave: "No saved game in this browser yet. The game saves itself while you play.",
      resume: "Resume",
      saveBlocked: "This browser blocks storage for this site, so your game is not saved.",
      saveHint: "Saved in this browser. Time stands still while you are in the menu.",
      save: {
        openingSettlement: "Before the first raid",
        summary: "{{progress}} · {{time}} played",
        wave: "Wave {{wave}}",
        wavesCleared_one: "{{count}} wave cleared",
        wavesCleared_other: "{{count}} waves cleared",
      },
      settings: "Settings",
      source: "Source code on GitHub",
      technicalNote: "Free, no account. The game runs in your browser on a Rust simulation.",
      title: "Raid Defense",
    },
    play: playTexts.en,
    problem: {
      crash: {
        body: "The game stopped because of an error. Your game was saved up to the last second before it. Reload the page and choose Resume.",
        title: "Something went wrong",
      },
      details: "Error details",
      files: {
        body: "Part of the game could not be downloaded. Check your connection, then reload the page.",
        title: "The game did not load",
      },
      noWebGL: {
        body: "This browser cannot show 3D graphics (WebGL 2), so the game cannot start. Turn on hardware acceleration in the browser settings, update the browser, or try another one.",
        title: "This game needs 3D graphics",
      },
      reload: "Reload page",
      report: "Report this problem on GitHub",
      save: {
        body: "The saved game does not match this version of the game or was damaged, so it cannot go on. A new game replaces it.",
        title: "This saved game cannot be opened",
      },
      start: {
        body: "The game could not start. Reload the page to try again.",
        title: "The game did not start",
      },
    },
    settings: {
      actions: {
        back: "Back",
        deleteSavedGame: "Delete saved game",
        deleteWarning: "The saved game is gone for good after this.",
        keepSavedGame: "Keep it",
        resetPresentation: "Reset display settings",
        resetScenario: "Reset scenario",
      },
      compactStatus: {
        description: "Put the numbers at the top of the game closer together.",
        title: "Compact numbers",
      },
      intro:
        "These settings change how the game looks, not how it plays. They also apply to a saved game.",
      language: {
        description: "Applies to the menu, the game and the scenario editor.",
        german: "Deutsch",
        english: "English",
        title: "Language",
      },
      presentation: "Display",
      reduceMotion: {
        description: "Turn off moving menus and bars, and the wood chips and impacts on the battlefield. The game runs at the same speed.",
        title: "Reduce motion",
      },
      scenarioEditor: "Scenario editor",
      sectionsLabel: "Settings sections",
      title: "Settings",
      touchGuidance: {
        description: "Show the tap, drag, and pinch hint over the battlefield on phones.",
        title: "Touch hints",
      },
    },
  },
  de: {
    editor: editorTexts.de,
    game: {
      continueEndless: "Mit endlosen Überfällen weiterspielen",
      defeat: {
        body: "Plünderer sind eingedrungen und haben es zerstört. Sie greifen das Rathaus an, wenn kein gelagertes Holz mehr zu stehlen ist.",
        title: "Das Rathaus ist gefallen",
      },
      endlessOver: {
        body: "Es fiel in den endlosen Überfällen. Das Szenario bleibt gewonnen.",
        title: "Am Ende ist das Rathaus gefallen",
      },
      keepWatching: "Siedlung ansehen",
      loading: "Das Spiel wird geladen…",
      menu: "Menü",
      newGame: "Neues Spiel",
      openedScenario: "Das Szenario „{{scenario}}“ ist jetzt offen. Du findest es im Hauptmenü.",
      outcomeRaids_one: "Du hast {{count}} Überfall abgewehrt.",
      outcomeRaids_other: "Du hast {{count}} Überfälle abgewehrt.",
      toMenu: "Hauptmenü",
      victory: {
        body: "Das war der letzte Überfall dieses Szenarios, und das Rathaus steht noch.",
        title: "Du hast die Siedlung gehalten",
      },
      view: {
        failedBody: "Die 3D-Ansicht funktioniert nicht mehr. Das Spiel ist angehalten. Lade die Seite neu und wähle Fortsetzen.",
        failedTitle: "Das Spielfeld kann nicht gezeichnet werden",
        lostBody: "Der Browser hat den Grafikspeicher entzogen. Das Spiel ist angehalten und läuft weiter, sobald die Ansicht zurück ist. Wenn es so bleibt, lade die Seite neu und wähle Fortsetzen.",
        lostTitle: "Die 3D-Ansicht wurde unterbrochen",
      },
    },
    guide: {
      close: "Schließen",
      closeLabel: "Handbuch schließen",
      paused: "Das Spiel ist angehalten, während du liest.",
      title: "Handbuch zu Raid Defense",
    },
    menu: {
      cancel: "Abbrechen",
      description:
        "Deine Arbeiter holen Holz. Baue damit Türme und halte Plünderer von deinen Lagern und dem Rathaus fern. Sie kommen am Ende jedes Tages.",
      howToPlay: "So wird gespielt",
      kicker: "Siedlungsverteidigung",
      newGame: "Neues Spiel",
      replaceAndStart: "Ersetzen und starten",
      replaceWarning: "Ein neues Spiel ersetzt den derzeit gespeicherten Spielstand.",
      noSave: "Noch kein Spielstand in diesem Browser. Das Spiel speichert von selbst, während du spielst.",
      resume: "Fortsetzen",
      saveBlocked: "Dieser Browser sperrt den Speicher für diese Seite. Dein Spiel wird nicht gespeichert.",
      saveHint: "In diesem Browser gespeichert. Im Menü steht die Zeit still.",
      save: {
        openingSettlement: "Vor dem ersten Überfall",
        summary: "{{progress}} · {{time}} gespielt",
        wave: "Welle {{wave}}",
        wavesCleared_one: "{{count}} Welle abgeschlossen",
        wavesCleared_other: "{{count}} Wellen abgeschlossen",
      },
      settings: "Einstellungen",
      source: "Quellcode auf GitHub",
      technicalNote: "Kostenlos, ohne Konto. Das Spiel läuft in deinem Browser auf einer Rust-Simulation.",
      title: "Raid Defense",
    },
    play: playTexts.de,
    problem: {
      crash: {
        body: "Das Spiel wurde durch einen Fehler beendet. Es ist bis zur letzten Sekunde davor gespeichert. Lade die Seite neu und wähle Fortsetzen.",
        title: "Etwas ist schiefgegangen",
      },
      details: "Fehlerdetails",
      files: {
        body: "Ein Teil des Spiels konnte nicht heruntergeladen werden. Prüfe deine Verbindung und lade die Seite neu.",
        title: "Das Spiel wurde nicht geladen",
      },
      noWebGL: {
        body: "Dieser Browser kann keine 3D-Grafik (WebGL 2) anzeigen, daher startet das Spiel nicht. Schalte die Hardwarebeschleunigung in den Browsereinstellungen ein, aktualisiere den Browser oder nimm einen anderen.",
        title: "Dieses Spiel braucht 3D-Grafik",
      },
      reload: "Seite neu laden",
      report: "Dieses Problem auf GitHub melden",
      save: {
        body: "Der Spielstand passt nicht zu dieser Version des Spiels oder ist beschädigt und kann nicht fortgesetzt werden. Ein neues Spiel ersetzt ihn.",
        title: "Dieser Spielstand lässt sich nicht öffnen",
      },
      start: {
        body: "Das Spiel konnte nicht starten. Lade die Seite neu, um es noch einmal zu versuchen.",
        title: "Das Spiel ist nicht gestartet",
      },
    },
    settings: {
      actions: {
        back: "Zurück",
        deleteSavedGame: "Spielstand löschen",
        deleteWarning: "Der Spielstand ist danach endgültig weg.",
        keepSavedGame: "Behalten",
        resetPresentation: "Anzeige zurücksetzen",
        resetScenario: "Szenario zurücksetzen",
      },
      compactStatus: {
        description: "Rücke die Zahlen oben im Spiel enger zusammen.",
        title: "Kompakte Zahlen",
      },
      intro:
        "Diese Einstellungen ändern, wie das Spiel aussieht, nicht wie es sich spielt. Sie gelten auch für einen Spielstand.",
      language: {
        description: "Gilt für das Menü, das Spiel und den Szenarioeditor.",
        german: "Deutsch",
        english: "English",
        title: "Sprache",
      },
      presentation: "Anzeige",
      reduceMotion: {
        description: "Schalte bewegte Menüs und Balken ab, und auf dem Spielfeld Holzspäne und Einschläge. Das Spiel läuft gleich schnell.",
        title: "Bewegung reduzieren",
      },
      scenarioEditor: "Szenarioeditor",
      sectionsLabel: "Einstellungsbereiche",
      title: "Einstellungen",
      touchGuidance: {
        description: "Zeige auf Smartphones Hinweise für Tippen, Ziehen und Zoomen über dem Spielfeld.",
        title: "Touch-Hinweise",
      },
    },
  },
} satisfies TranslationResources<AppLocale>;
