const PLAIN_NUMBER_LIMIT = 1e21;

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

  return isInteger ? value.toFixed(0) : value.toFixed(2);
}
