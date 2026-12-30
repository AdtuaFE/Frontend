// Amounts from the API can carry up to 10 decimals: the backend splits prices exactly and only
// rounds when real money moves. Add and compare the raw amounts, then round once to show them.

/** Drops floating point noise (0.1 + 0.2) without touching the backend's 10 decimals. */
export const exact = (n: number) => Number(Number(n.toFixed(10)).toPrecision(15)) || 0;

/** The amount as whole cents plus whatever is left, read from its decimal digits, not from float maths. */
function split(n: number) {
  const abs = Math.abs(exact(n));
  // Past 15 digits a float can't hold 10 decimals, so read the ones it does hold.
  const [whole, decimals = ""] = (abs < 1e5 ? abs.toFixed(10) : abs.toPrecision(15)).split(".");
  const digits = decimals.padEnd(10, "0");
  return { negative: n < 0, cents: Number(whole) * 100 + Number(digits.slice(0, 2)), rest: digits.slice(2) };
}
const fromCents = (cents: number, negative: boolean) => (negative ? -cents : cents) / 100 || 0;

/** Nearest cent, half a cent away from zero like the database: 1.005 is 1.01. For prices, fees and refunds. */
export function roundCents(n: number): number {
  const { negative, cents, rest } = split(n);
  return fromCents(cents + (rest[0] >= "5" ? 1 : 0), negative);
}

/** Whole cents, rounded down: what a balance can really pay for. */
export function floorCents(n: number): number {
  const { negative, cents, rest } = split(n);
  return fromCents(cents + (negative && Number(rest) > 0 ? 1 : 0), negative);
}

/** Whole cents, rounded up: what to add so a balance covers an amount. */
export const ceilCents = (n: number) => -floorCents(-n) || 0;

/** Prices and top-ups are real money, so only plain amounts without fractions of a cent (not "1e2" or "0x10"). */
export const isWholeCents = (value: string) =>
  /^\s*(\d+\.?\d*|\.\d+)\s*$/.test(value) && Number(Number(value).toFixed(2)) === Number(value);

export const WHOLE_CENTS_ERROR = "Use at most 2 decimals";
