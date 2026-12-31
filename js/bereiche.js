// Eine einzige Liste aller Bereiche. Seitenleiste, Startkacheln und das
// Umschalten der Panels lesen alle hier - sonst vergisst man beim nächsten
// neuen Bereich garantiert eine der Stellen.

export const GRUPPEN = ['Geld', 'Alltag', 'Freizeit', 'Gesundheit'];

export const BEREICHE = [
  {
    tab: 'flow', panel: 'panel-flow', symbol: 'flow', kennzahl: 'flow', gruppe: 'Geld',
    titel: 'Geldfluss',
    text: 'Wohin dein Geld jeden Monat fließt, als Sankey-Diagramm.',
  },
  {
    tab: 'accounts', panel: 'panel-accounts', symbol: 'konten', kennzahl: 'konten', gruppe: 'Geld',
    titel: 'Konten',
    text: 'Deine Konten, ihre Stände und die Umbuchungen dazwischen.',
  },
  {
    tab: 'schulden', panel: 'panel-schulden', symbol: 'schulden', kennzahl: 'schulden', gruppe: 'Geld',
    titel: 'Schulden',
    text: 'Wer dir was schuldet und was du schuldest – per Satz erfasst.',
  },
  {
    tab: 'gruppen', panel: 'panel-gruppen', symbol: 'gruppen', kennzahl: 'gruppen', gruppe: 'Geld',
    titel: 'Gruppenkasse',
    text: 'Gemeinsame Ausgaben einer Reise – und wer am Ende wem was zahlt.',
  },
  {
    tab: 'tanken', panel: 'panel-tanken', symbol: 'tanken', kennzahl: 'tanken', gruppe: 'Alltag',
    titel: 'Tanken',
    text: 'Verbrauch und Spritkosten über alle Tankfüllungen.',
  },
  {
    tab: 'strom', panel: 'panel-strom', symbol: 'strom', kennzahl: 'strom', gruppe: 'Alltag',
    titel: 'Strom',
    text: 'Zählerstände eintragen – Verbrauch und Monatskosten ergeben sich daraus.',
  },
  {
    tab: 'auto', panel: 'panel-auto', symbol: 'auto', kennzahl: 'auto', gruppe: 'Alltag',
    titel: 'Auto',
    text: 'Kosten, Kilometer und wann die nächste Wartung fällig ist.',
  },
  {
    tab: 'filament', panel: 'panel-filament', symbol: 'filament', kennzahl: 'filament', gruppe: 'Alltag',
    titel: 'Filamentlager',
    text: 'Dein Filamentschrank von vorn, mit jeder Spule an ihrem Platz.',
  },
  {
    tab: 'reise', panel: 'panel-reise', symbol: 'reise', kennzahl: 'reise', gruppe: 'Freizeit',
    titel: 'Reise-Inspo',
    text: 'Weltkarte mit Orten, die du mal besuchen willst.',
  },
  {
    tab: 'frei', panel: 'panel-frei', symbol: 'frei', kennzahl: 'frei', gruppe: 'Gesundheit',
    titel: 'Frei seit',
    text: 'Laufende Zähler für Nikotinfrei und Alkoholfrei.',
  },
];

export const BEREICH_IDS = BEREICHE.map(b => b.tab);

export const bereichZu = tab => BEREICHE.find(b => b.tab === tab) ?? null;

// Was auf der Startseite stehen kann. Die Kacheln sind ein Block, die
// Reihenfolge der Blöcke bestimmt der Nutzer.
export const WIDGETS = [
  { id: 'frei', titel: 'Frei seit', text: 'Laufende Zähler für Nikotinfrei und Alkoholfrei.' },
  { id: 'karten', titel: 'Bereichskacheln', text: 'Die Bereiche mit ihrer wichtigsten Zahl.' },
  { id: 'nachrichten', titel: 'Finanznachrichten', text: 'Schlagzeilen des Tages.' },
];

export const WIDGET_IDS = WIDGETS.map(w => w.id);

// Startzustand. Erreichbar ist ohnehin alles über die Seitenleiste - die
// Kacheln zeigen nur, wo es gerade etwas zu sehen gibt.
export const START_VORGABE = {
  widgets: ['frei', 'karten', 'nachrichten'],
  karten: ['flow', 'accounts', 'tanken', 'auto'],
  favoriten: [],
  muenze: true,
};
