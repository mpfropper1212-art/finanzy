// Nachschlagewerte fürs Filamentlager: was leere Spulen wiegen und was
// Filament ungefähr kostet. Beides sind Richtwerte - eigene Angaben an der
// Spule gehen immer vor.

// Leergewichte aus der Gemeinschaftsdatenbank SpoolmanDB (MIT-Lizenz),
// Stand November 2026. Die erste Zeile je Hersteller wird vorgeschlagen.
export const LEERGEWICHTE = [
  { hersteller: 'Bambu Lab', art: 'Kunststoff, auch mit Refill', g: 250 },
  { hersteller: 'eSUN', art: 'Pappe', g: 170 },
  { hersteller: 'eSUN', art: 'Pappe, leichte Ausführung', g: 153 },
  { hersteller: 'eSUN', art: 'Kunststoff', g: 240, sorten: ['ABS', 'ABS+', 'PETG', 'TPU', 'HIPS'] },
  { hersteller: 'Anycubic', art: 'Kunststoff', g: 127 },
  { hersteller: 'Anycubic', art: 'Pappe', g: 125 },
  { hersteller: 'Geeetech', art: 'Kunststoff', g: 180 },
  { hersteller: '3DHoJor', art: 'Standard', g: 169 },
  { hersteller: 'Creality', art: 'Pappe', g: 120 },
  { hersteller: 'Creality', art: 'Kunststoff', g: 225, sorten: ['PETG'] },
  { hersteller: 'Das Filament', art: 'Standard', g: 214 },
  { hersteller: 'Devil Design', art: 'Standard', g: 260 },
  { hersteller: 'Elegoo', art: 'Pappe', g: 154 },
  { hersteller: 'Extrudr', art: 'Standard', g: 260 },
  { hersteller: 'Jayo', art: 'Pappe', g: 120 },
  { hersteller: 'Overture', art: 'Pappe', g: 155 },
  { hersteller: 'Polymaker', art: 'Pappe', g: 140 },
  { hersteller: 'Polymaker', art: 'Kunststoff', g: 250 },
  { hersteller: 'Prusament', art: 'Kunststoff', g: 193 },
  { hersteller: 'Sunlu', art: 'Kunststoff', g: 189 },
  { hersteller: '', art: 'Pappspule, Durchschnitt', g: 140 },
  { hersteller: '', art: 'Kunststoffspule, Durchschnitt', g: 200 },
];

// Einzelpreise für 1 kg ohne Mengenrabatt und Versand, Stand 25.12.2026.
// Bambu Lab: eigener Shop. Anycubic: Geizhals. Andere: 3DJake.
// `refill` ist derselbe Kunststoff ohne Spule.
export const KATALOG = [
  { hersteller: 'Bambu Lab', material: 'PLA Basic', preis: 19.99, refill: 16.99 },
  { hersteller: 'Bambu Lab', material: 'PLA Matte', preis: 19.99, refill: 16.99 },
  { hersteller: 'Bambu Lab', material: 'PLA Silk+', preis: 19.99, refill: 16.99 },
  { hersteller: 'Bambu Lab', material: 'PLA Tough+', preis: 26.99, refill: 23.99 },
  { hersteller: 'Bambu Lab', material: 'PLA Wood', preis: 27.99 },
  { hersteller: 'Bambu Lab', material: 'PLA-CF', preis: 29.99, refill: 26.99 },
  { hersteller: 'Bambu Lab', material: 'PETG Basic', preis: 18.99, refill: 15.99 },
  { hersteller: 'Bambu Lab', material: 'PETG Matte', preis: 18.99, refill: 15.99 },
  { hersteller: 'Bambu Lab', material: 'PETG Translucent', preis: 19.99, refill: 16.99 },
  { hersteller: 'Bambu Lab', material: 'PETG-CF', preis: 35.99, refill: 32.99 },
  { hersteller: 'Bambu Lab', material: 'ABS', preis: 19.99, refill: 16.99 },
  { hersteller: 'Bambu Lab', material: 'ASA', preis: 14.99 },
  { hersteller: 'Bambu Lab', material: 'TPU 95A HF', preis: 20.99 },
  { hersteller: 'Bambu Lab', material: 'TPU for AMS', preis: 23.99, refill: 21.59 },
  { hersteller: 'eSUN', material: 'PLA Basic', preis: 12.49, refill: 11.99 },
  { hersteller: 'eSUN', material: 'PLA+', preis: 13.29, refill: 12.59 },
  { hersteller: 'eSUN', material: 'PETG Basic', preis: 12.99, refill: 11.99 },
  { hersteller: 'eSUN', material: 'ABS', preis: 15.99 },
  { hersteller: 'eSUN', material: 'ABS+', preis: 14.39 },
  { hersteller: 'eSUN', material: 'ASA+', preis: 21.59 },
  { hersteller: 'Anycubic', material: 'PLA', preis: 15.13 },
  { hersteller: 'Geeetech', material: 'PLA', preis: 12.99 },
  { hersteller: 'Geeetech', material: 'PETG', preis: 11.99 },
  { hersteller: 'Elegoo', material: 'PLA Basic', preis: 11.59, refill: 9.99 },
  { hersteller: 'Elegoo', material: 'PLA+', preis: 11.19 },
  { hersteller: 'Elegoo', material: 'PETG', preis: 11.19 },
  { hersteller: 'Sunlu', material: 'PLA+', preis: 15.29 },
  { hersteller: 'Sunlu', material: 'PETG', preis: 12.59 },
  { hersteller: 'Sunlu', material: 'ABS', preis: 14.99 },
  { hersteller: 'Sunlu', material: 'ASA', preis: 21.99 },
];

// Üblicher Kilopreis (Median vieler Shops, threedom.de, 25.12.2026), wenn der
// Hersteller nicht in der Liste steht.
export const SORTENPREIS = { PLA: 19.99, 'PLA+': 17.99, PETG: 18.99, ABS: 21.5, ASA: 31.49, TPU: 47.1 };

// Bambu Lab nennt für den P2S an 230 V rund 200 W im laufenden PLA-Druck.
export const DRUCKER_WATT = 200;
