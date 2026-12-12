const PLAIN_NUMBER_LIMIT = 1e21;
const MAX_FRACTION_DIGITS = 15;

const plainIntegerFormat = new Intl.NumberFormat("en-US", {
  useGrouping: false,
  maximumFractionDigits: 0,
});

const plainDecimalFormat = new Intl.NumberFormat("en-US", {
  useGrouping: false,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatNumber(value: number): string {
  const isInteger = Number.isInteger(value);

  // `toFixed` emite notación científica a partir de 1e21; Intl la pinta plana.
  if (Number.isFinite(value) && Math.abs(value) >= PLAIN_NUMBER_LIMIT) {
    return (isInteger ? plainIntegerFormat : plainDecimalFormat).format(value);
  }

  if (isInteger) {
    return value.toFixed(0);
  }

  // Dos decimales dejan la cifra en cero: se suben hasta que se distinga.
  for (let digits = 2; digits <= MAX_FRACTION_DIGITS; digits += 1) {
    const text = value.toFixed(digits);
    if (Number(text) !== 0) {
      return text;
    }
  }

  return value.toFixed(MAX_FRACTION_DIGITS);
}
