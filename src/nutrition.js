// Ernährungswerte aus Apple Health (zum Beispiel von Yazio). Der Zusatz trennt sie von Laborwerten wie Eiweiss oder Zucker.
// phrase: Wortstamm für die Sätze der Karte «Zusammenhänge». live: Name in der App Health Auto Export.
const KCAL = { kcal: 1, Cal: 1, kJ: 1 / 4.184, cal: 0.001, J: 1 / 4184 };
const GRAM = { g: 1, mg: 0.001, kg: 1000, oz: 28.349523125 };

const food = (parameter, id, live, phrase, unit = 'g', factors = GRAM) =>
  ({ id: `HKQuantityTypeIdentifierDietary${id}`, live, phrase, q: { parameter, unit, mode: 'food', digits: 0, factors } });

export const NUTRITION = [
  food('Energie (Ernährung)', 'EnergyConsumed', 'dietary_energy', 'Energie', 'kcal', KCAL),
  food('Eiweiss (Ernährung)', 'Protein', 'protein', 'Eiweiss'),
  food('Kohlenhydrate (Ernährung)', 'Carbohydrates', 'carbohydrates', 'Kohlenhydrat'),
  food('Zucker (Ernährung)', 'Sugar', 'dietary_sugar', 'Zucker'),
  food('Ballaststoffe (Ernährung)', 'Fiber', 'fiber', 'Ballaststoff'),
  food('Fett (Ernährung)', 'FatTotal', 'total_fat', 'Fett'),
];
export const NUTRITION_PARAMETERS = new Set(NUTRITION.map((n) => n.q.parameter));
