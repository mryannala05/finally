const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const num = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });

export const DASH = "—";

export const money = (v: number | null | undefined) => (v == null ? DASH : usd.format(v));
export const price = (v: number | null | undefined) => (v == null ? DASH : num.format(v));
export const quantity = (v: number) => qty.format(v);

const sign = (v: number) => (v >= 0.005 ? "+" : v <= -0.005 ? "-" : "");

export const signedMoney = (v: number) => sign(v) + usd.format(Math.abs(v));
export const percent = (v: number | null | undefined) =>
  v == null ? DASH : `${sign(v)}${Math.abs(v).toFixed(2)}%`;

export const tone = (v: number | null | undefined) =>
  v == null || Math.abs(v) < 0.005 ? "text-muted" : v > 0 ? "text-up" : "text-down";
