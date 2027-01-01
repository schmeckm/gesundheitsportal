// Impfungen: gegen welche Krankheiten ein Eintrag schützt, auch aus dem Produktnamen erkannt.
// Die Liste steht auch in client/src/vaccines.js, test/vaccinations.test.js prüft, dass beide gleich sind.
export const DISEASES = {
  diphtherie: 'Diphtherie', tetanus: 'Starrkrampf', keuchhusten: 'Keuchhusten', polio: 'Kinderlähmung', hib: 'Hib', hepatitis_a: 'Hepatitis A', hepatitis_b: 'Hepatitis B',
  masern: 'Masern', mumps: 'Mumps', roeteln: 'Röteln', varizellen: 'Windpocken', zoster: 'Gürtelrose', hpv: 'HPV', pneumokokken: 'Pneumokokken', meningokokken: 'Meningokokken',
  grippe: 'Grippe', covid: 'Covid-19', rsv: 'RSV', fsme: 'Zecken (FSME)', gelbfieber: 'Gelbfieber', tollwut: 'Tollwut', typhus: 'Typhus', andere: 'Andere',
};

const DT = ['diphtherie', 'tetanus'];
const MMR = ['masern', 'mumps', 'roeteln'];
// Bekannte Produkte, genauere Namen zuerst. Nicht gelistete liest die KI aus den Spalten des Ausweises, oder man kreuzt sie selbst an.
const PRODUCTS = [
  [/infanrix[\s-]*hexa|hexyon|vaxelis/i, [...DT, 'keuchhusten', 'polio', 'hib', 'hepatitis_b']],
  [/pentavac/i, [...DT, 'keuchhusten', 'polio', 'hib']],
  [/boostrix[\s-]*polio|repevax|tetravac/i, [...DT, 'keuchhusten', 'polio']],
  [/boostrix|covaxis/i, [...DT, 'keuchhusten']],
  [/revaxis/i, [...DT, 'polio']],
  [/ditebooster|td[\s-]*pur/i, DT],
  [/priorix[\s-]*tetra|proquad/i, [...MMR, 'varizellen']],
  [/priorix|m-?m-?r[\s-]*vax/i, MMR],
  [/varivax|varilrix/i, ['varizellen']],
  [/shingrix|zostavax/i, ['zoster']],
  [/twinrix/i, ['hepatitis_a', 'hepatitis_b']],
  [/havrix|epaxal|vaqta/i, ['hepatitis_a']],
  [/engerix|heprivax|hbvaxpro|fendrix/i, ['hepatitis_b']],
  [/gardasil|cervarix/i, ['hpv']],
  [/prevenar|synflorix|vaxneuvance|pneumovax|capvaxive/i, ['pneumokokken']],
  [/menveo|nimenrix|menquadfi|menjugate|neisvac|bexsero/i, ['meningokokken']],
  [/fluarix|vaxigrip|efluelda|influvac|fluad|flucelvax/i, ['grippe']],
  [/comirnaty|spikevax|nuvaxovid|jcovden/i, ['covid']],
  [/abrysvo|arexvy|mresvia/i, ['rsv']],
  [/encepur|fsme[\s-]*immun/i, ['fsme']],
  [/stamaril/i, ['gelbfieber']],
  [/rabipur|verorab/i, ['tollwut']],
  [/vivotif|typhim/i, ['typhus']],
];

export const cleanDiseases = (xs) => Object.keys(DISEASES).filter((k) => Array.isArray(xs) && xs.includes(k));
// Ein bekanntes Produkt geht vor, was die KI an Kreuzen gelesen hat
export const diseasesOf = (name, fallback = []) => PRODUCTS.find(([re]) => re.test(name || ''))?.[1] ?? cleanDiseases(fallback);
export const diseaseText = (keys) => keys.map((k) => DISEASES[k]).join(', ');
