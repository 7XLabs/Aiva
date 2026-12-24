import type { Business } from "./types";

// Formats an amount in the business's own currency ("$14", "₹500", "€12.50").
export function formatMoney(
  amount: number,
  business: Pick<Business, "currency"> | undefined = undefined
): string {
  const currency = business?.currency ?? "USD";
  try {
    return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: Number.isInteger(amount) ? 0 : undefined,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}
