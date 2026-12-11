/* CTM Assessment message catalogue: parsons. Edit the JSON only (scripts/check-locales.py).
 * The texts of the shared drag-and-drop input (ui/ctm-parsons-input.js): the
 * headers, the keyboard instructions and the live announcements. The widget
 * reads them with CTMLocales.table("parsons", lang). */
CTMLocales.add("parsons",
/*BEGIN-JSON*/
{
  "$languages": [
    "en",
    "de",
    "nb",
    "nn"
  ],
  "en": {
    "usedHeader": "Construct your solution here:",
    "availableHeader": "Drag from here:",
    "instructions": "To move an item with the keyboard: press Space or Enter to pick it up, use the arrow keys to move it, press Space or Enter to drop it and Escape to cancel. Delete returns a picked-up or focused item.",
    "itemRole": "draggable item",
    "listAvailable": "Available items",
    "listAnswer": {
      "$args": [
        "number"
      ],
      "$t": "Answer list {number}"
    },
    "listCell": {
      "$args": [
        "column",
        "row"
      ],
      "$t": "{column}, {row}"
    },
    "listColumn": {
      "$args": [
        "number"
      ],
      "$t": "Column {number}"
    },
    "listRow": {
      "$args": [
        "number"
      ],
      "$t": "Row {number}"
    },
    "grabbed": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "Picked up {item}, position {position} of {count} in {list}."
    },
    "moved": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item}, position {position} of {count} in {list}."
    },
    "dropped": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "Dropped {item}, position {position} of {count} in {list}."
    },
    "cancelled": {
      "$args": [
        "item",
        "list"
      ],
      "$t": "Move cancelled; {item} is back in {list}."
    },
    "returned": {
      "$args": [
        "item"
      ],
      "$t": "{item} returned to the available items."
    },
    "removed": {
      "$args": [
        "item"
      ],
      "$t": "{item} removed from the answer."
    },
    "copied": {
      "$args": [
        "item",
        "list"
      ],
      "$t": "A copy of {item} was added to {list}."
    },
    "firstPosition": "Already first.",
    "lastPosition": "Already last.",
    "noNeighbour": "There is no list in that direction.",
    "cellTaken": "That place is taken.",
    "listFull": {
      "$args": [
        "list"
      ],
      "$t": "There is no free place in {list}."
    },
    "nothingHere": "Nothing to pick up here.",
    "flip": "Switch between vertical and horizontal layout",
    "layoutVertical": "Vertical layout.",
    "layoutHorizontal": "Horizontal layout.",
    "clearAll": "Remove all items from the answer",
    "clearedAll": "All items removed from the answer.",
    "bin": "Drop an item here to remove it",
    "readonly": "The answer is locked.",
    "answerLabel": {
      "$args": [
        "name"
      ],
      "$t": "Drag and drop answer: {name}"
    },
    "feedbackChanges": {
      "$args": [
        "n"
      ],
      "$t": "Steps to change: {n}."
    },
    "feedbackMissing": {
      "$args": [
        "keys"
      ],
      "$t": "Missing steps: {keys}."
    },
    "feedbackExtra": {
      "$args": [
        "keys"
      ],
      "$t": "Steps that do not belong: {keys}."
    },
    "feedbackMust": {
      "$args": [
        "before",
        "after"
      ],
      "$t": "{before} must come before {after}."
    },
    "feedbackPlaced": {
      "$args": [
        "right",
        "total"
      ],
      "$t": "Placed correctly: {right} of {total}."
    }
  },
  "de": {
    "usedHeader": "Ihre Lösung hier aufbauen:",
    "availableHeader": "Von hier ziehen:",
    "instructions": "Element mit der Tastatur verschieben: Mit Leertaste oder Eingabetaste aufnehmen, mit den Pfeiltasten bewegen, mit Leertaste oder Eingabetaste ablegen, mit Escape abbrechen. Entf gibt ein aufgenommenes oder markiertes Element zurück.",
    "itemRole": "verschiebbares Element",
    "listAvailable": "Verfügbare Elemente",
    "listAnswer": {
      "$args": [
        "number"
      ],
      "$t": "Antwortliste {number}"
    },
    "listCell": {
      "$args": [
        "column",
        "row"
      ],
      "$t": "{column}, {row}"
    },
    "listColumn": {
      "$args": [
        "number"
      ],
      "$t": "Spalte {number}"
    },
    "listRow": {
      "$args": [
        "number"
      ],
      "$t": "Zeile {number}"
    },
    "grabbed": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item} aufgenommen, Position {position} von {count} in {list}."
    },
    "moved": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item}, Position {position} von {count} in {list}."
    },
    "dropped": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item} abgelegt, Position {position} von {count} in {list}."
    },
    "cancelled": {
      "$args": [
        "item",
        "list"
      ],
      "$t": "Verschieben abgebrochen; {item} ist wieder in {list}."
    },
    "returned": {
      "$args": [
        "item"
      ],
      "$t": "{item} zu den verfügbaren Elementen zurückgelegt."
    },
    "removed": {
      "$args": [
        "item"
      ],
      "$t": "{item} aus der Antwort entfernt."
    },
    "copied": {
      "$args": [
        "item",
        "list"
      ],
      "$t": "Eine Kopie von {item} wurde zu {list} hinzugefügt."
    },
    "firstPosition": "Schon an erster Stelle.",
    "lastPosition": "Schon an letzter Stelle.",
    "noNeighbour": "In dieser Richtung gibt es keine Liste.",
    "cellTaken": "Dieser Platz ist belegt.",
    "listFull": {
      "$args": [
        "list"
      ],
      "$t": "In {list} ist kein Platz frei."
    },
    "nothingHere": "Hier gibt es nichts aufzunehmen.",
    "flip": "Zwischen senkrechter und waagerechter Anordnung wechseln",
    "layoutVertical": "Senkrechte Anordnung.",
    "layoutHorizontal": "Waagerechte Anordnung.",
    "clearAll": "Alle Elemente aus der Antwort entfernen",
    "clearedAll": "Alle Elemente aus der Antwort entfernt.",
    "bin": "Element hier ablegen, um es zu entfernen",
    "readonly": "Die Antwort ist gesperrt.",
    "answerLabel": {
      "$args": [
        "name"
      ],
      "$t": "Antwort durch Ziehen und Ablegen: {name}"
    },
    "feedbackChanges": {
      "$args": [
        "n"
      ],
      "$t": "Zu ändernde Schritte: {n}."
    },
    "feedbackMissing": {
      "$args": [
        "keys"
      ],
      "$t": "Fehlende Schritte: {keys}."
    },
    "feedbackExtra": {
      "$args": [
        "keys"
      ],
      "$t": "Schritte, die nicht dazugehören: {keys}."
    },
    "feedbackMust": {
      "$args": [
        "before",
        "after"
      ],
      "$t": "{before} muss vor {after} stehen."
    },
    "feedbackPlaced": {
      "$args": [
        "right",
        "total"
      ],
      "$t": "Richtig platziert: {right} von {total}."
    }
  },
  "nb": {
    "usedHeader": "Bygg løsningen din her:",
    "availableHeader": "Dra herfra:",
    "instructions": "Slik flytter du et element med tastaturet: trykk mellomrom eller Enter for å løfte det, bruk piltastene for å flytte det, trykk mellomrom eller Enter for å slippe det og Escape for å avbryte. Delete legger et løftet eller valgt element tilbake.",
    "itemRole": "element som kan flyttes",
    "listAvailable": "Tilgjengelige elementer",
    "listAnswer": {
      "$args": [
        "number"
      ],
      "$t": "Svarliste {number}"
    },
    "listCell": {
      "$args": [
        "column",
        "row"
      ],
      "$t": "{column}, {row}"
    },
    "listColumn": {
      "$args": [
        "number"
      ],
      "$t": "Kolonne {number}"
    },
    "listRow": {
      "$args": [
        "number"
      ],
      "$t": "Rad {number}"
    },
    "grabbed": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "Løftet {item}, plass {position} av {count} i {list}."
    },
    "moved": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item}, plass {position} av {count} i {list}."
    },
    "dropped": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "Slapp {item}, plass {position} av {count} i {list}."
    },
    "cancelled": {
      "$args": [
        "item",
        "list"
      ],
      "$t": "Flyttingen er avbrutt; {item} er tilbake i {list}."
    },
    "returned": {
      "$args": [
        "item"
      ],
      "$t": "{item} er lagt tilbake blant de tilgjengelige elementene."
    },
    "removed": {
      "$args": [
        "item"
      ],
      "$t": "{item} er fjernet fra svaret."
    },
    "copied": {
      "$args": [
        "item",
        "list"
      ],
      "$t": "En kopi av {item} er lagt til i {list}."
    },
    "firstPosition": "Står allerede først.",
    "lastPosition": "Står allerede sist.",
    "noNeighbour": "Det er ingen liste i den retningen.",
    "cellTaken": "Den plassen er opptatt.",
    "listFull": {
      "$args": [
        "list"
      ],
      "$t": "Det er ingen ledig plass i {list}."
    },
    "nothingHere": "Det er ingenting å løfte her.",
    "flip": "Bytt mellom loddrett og vannrett oppsett",
    "layoutVertical": "Loddrett oppsett.",
    "layoutHorizontal": "Vannrett oppsett.",
    "clearAll": "Fjern alle elementer fra svaret",
    "clearedAll": "Alle elementer er fjernet fra svaret.",
    "bin": "Slipp et element her for å fjerne det",
    "readonly": "Svaret er låst.",
    "answerLabel": {
      "$args": [
        "name"
      ],
      "$t": "Svar med dra og slipp: {name}"
    },
    "feedbackChanges": {
      "$args": [
        "n"
      ],
      "$t": "Steg som må endres: {n}."
    },
    "feedbackMissing": {
      "$args": [
        "keys"
      ],
      "$t": "Manglende steg: {keys}."
    },
    "feedbackExtra": {
      "$args": [
        "keys"
      ],
      "$t": "Steg som ikke hører med: {keys}."
    },
    "feedbackMust": {
      "$args": [
        "before",
        "after"
      ],
      "$t": "{before} må komme før {after}."
    },
    "feedbackPlaced": {
      "$args": [
        "right",
        "total"
      ],
      "$t": "Riktig plassert: {right} av {total}."
    }
  },
  "nn": {
    "usedHeader": "Bygg løysinga di her:",
    "availableHeader": "Dra herfrå:",
    "instructions": "Slik flyttar du eit element med tastaturet: trykk mellomrom eller Enter for å løfte det, bruk piltastane for å flytte det, trykk mellomrom eller Enter for å sleppe det og Escape for å avbryte. Delete legg eit løfta eller valt element tilbake.",
    "itemRole": "element som kan flyttast",
    "listAvailable": "Tilgjengelege element",
    "listAnswer": {
      "$args": [
        "number"
      ],
      "$t": "Svarliste {number}"
    },
    "listCell": {
      "$args": [
        "column",
        "row"
      ],
      "$t": "{column}, {row}"
    },
    "listColumn": {
      "$args": [
        "number"
      ],
      "$t": "Kolonne {number}"
    },
    "listRow": {
      "$args": [
        "number"
      ],
      "$t": "Rad {number}"
    },
    "grabbed": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "Løfta {item}, plass {position} av {count} i {list}."
    },
    "moved": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "{item}, plass {position} av {count} i {list}."
    },
    "dropped": {
      "$args": [
        "item",
        "list",
        "position",
        "count"
      ],
      "$t": "Sleppte {item}, plass {position} av {count} i {list}."
    },
    "cancelled": {
      "$args": [
        "item",
        "list"
      ],
      "$t": "Flyttinga er avbroten; {item} er tilbake i {list}."
    },
    "returned": {
      "$args": [
        "item"
      ],
      "$t": "{item} er lagt tilbake mellom dei tilgjengelege elementa."
    },
    "removed": {
      "$args": [
        "item"
      ],
      "$t": "{item} er fjerna frå svaret."
    },
    "copied": {
      "$args": [
        "item",
        "list"
      ],
      "$t": "Ein kopi av {item} er lagt til i {list}."
    },
    "firstPosition": "Står allereie først.",
    "lastPosition": "Står allereie sist.",
    "noNeighbour": "Det er inga liste i den retninga.",
    "cellTaken": "Den plassen er oppteken.",
    "listFull": {
      "$args": [
        "list"
      ],
      "$t": "Det er ingen ledig plass i {list}."
    },
    "nothingHere": "Det er ingenting å løfte her.",
    "flip": "Byt mellom loddrett og vassrett oppsett",
    "layoutVertical": "Loddrett oppsett.",
    "layoutHorizontal": "Vassrett oppsett.",
    "clearAll": "Fjern alle element frå svaret",
    "clearedAll": "Alle element er fjerna frå svaret.",
    "bin": "Slepp eit element her for å fjerne det",
    "readonly": "Svaret er låst.",
    "answerLabel": {
      "$args": [
        "name"
      ],
      "$t": "Svar med dra og slepp: {name}"
    },
    "feedbackChanges": {
      "$args": [
        "n"
      ],
      "$t": "Steg som må endrast: {n}."
    },
    "feedbackMissing": {
      "$args": [
        "keys"
      ],
      "$t": "Manglande steg: {keys}."
    },
    "feedbackExtra": {
      "$args": [
        "keys"
      ],
      "$t": "Steg som ikkje høyrer med: {keys}."
    },
    "feedbackMust": {
      "$args": [
        "before",
        "after"
      ],
      "$t": "{before} må kome før {after}."
    },
    "feedbackPlaced": {
      "$args": [
        "right",
        "total"
      ],
      "$t": "Rett plassert: {right} av {total}."
    }
  }
}
/*END-JSON*/
);
