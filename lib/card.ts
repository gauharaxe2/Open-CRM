export function cardBrand(number: string) {
  if (/^4/.test(number)) return "Visa";
  if (/^5[1-5]/.test(number) || /^2[2-7]/.test(number)) return "Mastercard";
  if (/^3[47]/.test(number)) return "American Express";
  return "Card";
}

export function luhnOk(number: string) {
  let sum = 0;
  let doubleDigit = false;
  for (let i = number.length - 1; i >= 0; i -= 1) {
    let digit = Number(number[i]);
    if (doubleDigit) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    doubleDigit = !doubleDigit;
  }
  return sum % 10 === 0;
}

export function readCard(input: {
  name: unknown;
  number: unknown;
  expMonth: unknown;
  expYear: unknown;
  cvc: unknown;
}) {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const number = typeof input.number === "string" ? input.number.replace(/\s+/g, "") : "";
  const cvc = typeof input.cvc === "string" ? input.cvc.trim() : "";
  const expMonth = Number(input.expMonth);
  const expYear = Number(input.expYear);
  if (name.length < 2) throw new Error("Enter the name on the card");
  if (!/^\d{13,19}$/.test(number) || !luhnOk(number)) throw new Error("Enter a valid card number");
  if (!Number.isInteger(expMonth) || expMonth < 1 || expMonth > 12) throw new Error("Enter a valid expiry month");
  if (!Number.isInteger(expYear) || expYear < 2026 || expYear > 2100) throw new Error("Enter a valid expiry year");
  const expires = new Date(expYear, expMonth, 0, 23, 59, 59);
  if (expires.getTime() < Date.now()) throw new Error("That card has expired");
  if (!/^\d{3,4}$/.test(cvc)) throw new Error("Enter the security code");
  return {
    name,
    brand: cardBrand(number),
    last4: number.slice(-4),
    expMonth,
    expYear,
  };
}
