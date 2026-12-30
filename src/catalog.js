// Katalog gängiger Präparate. Dosierungen trägst du selbst aus der Packungsbeilage ein.
// spacing: true = Präparat kann die Aufnahme von L-Thyroxin verringern (Mindestabstand einhalten).
export const THYROXIN_SPACING_HOURS = 4;

export const CATALOG = [
  { name: 'L-Thyroxin', category: 'Schilddrüse', ingredients: ['Levothyroxin'] },

  { name: 'Ibuprofen', category: 'Schmerz / Fieber', ingredients: ['Ibuprofen'] },
  { name: 'Paracetamol', category: 'Schmerz / Fieber', ingredients: ['Paracetamol'] },
  { name: 'Acetylsalicylsäure (Aspirin)', category: 'Schmerz / Fieber', ingredients: ['Acetylsalicylsäure'] },

  { name: 'Erkältungspräparat (Kombination)', category: 'Erkältung / Grippe', ingredients: ['Kombination, Packung prüfen'] },
  { name: 'Grippemittel (Kombination)', category: 'Erkältung / Grippe', ingredients: ['Kombination, Packung prüfen'] },
  { name: 'Xylometazolin Nasenspray', category: 'Erkältung / Grippe', ingredients: ['Xylometazolin'] },
  { name: 'Ambroxol Hustensaft', category: 'Erkältung / Grippe', ingredients: ['Ambroxol'] },
  { name: 'Cetirizin', category: 'Allergie', ingredients: ['Cetirizin'] },

  { name: 'Vitamin D3', category: 'Vitamine', ingredients: ['Colecalciferol'] },
  { name: 'Vitamin B12', category: 'Vitamine', ingredients: ['Cyanocobalamin'] },
  { name: 'Vitamin C', category: 'Vitamine', ingredients: ['Ascorbinsäure'] },
  { name: 'Omega-3', category: 'Nahrungsergänzung', ingredients: ['Omega-3-Fettsäuren'] },

  { name: 'Calcium', category: 'Mineralstoffe', ingredients: ['Calcium'], spacing: true },
  { name: 'Magnesium', category: 'Mineralstoffe', ingredients: ['Magnesium'], spacing: true },
  { name: 'Eisen', category: 'Mineralstoffe', ingredients: ['Eisen'], spacing: true },
  { name: 'Zink', category: 'Mineralstoffe', ingredients: ['Zink'], spacing: true },
  { name: 'Multivitamin', category: 'Vitamine', ingredients: ['Kombination, Packung prüfen'], spacing: true },
];
