import { describe, expect, it } from "vitest";
import { percent, signedMoney } from "@/lib/format";
import { addPoint, revalue } from "@/lib/portfolio";
import { applyPrices, emptyMarket } from "@/lib/usePriceStream";
import { portfolio, tick } from "./fixtures";

describe("portfolio calculations", () => {
  it("revalues positions and totals with live prices", () => {
    const live = revalue(portfolio, { AAPL: tick("AAPL", 200) });
    expect(live.total_value).toBe(10100);
    expect(live.unrealized_pnl).toBe(100);
    expect(live.positions[0].unrealized_pnl_percent).toBeCloseTo(5.263, 3);
  });

  it("counts a position without a price at average cost", () => {
    const unpriced = { ...portfolio, positions: [{ ...portfolio.positions[0], current_price: null }] };
    const live = revalue(unpriced, {});
    expect(live.total_value).toBe(10000);
    expect(live.positions[0].current_price).toBeNull();
  });

  it("formats signed values", () => {
    expect(percent(1.234)).toBe("+1.23%");
    expect(percent(-1.234)).toBe("-1.23%");
    expect(percent(null)).toBe("—");
    expect(signedMoney(-12.5)).toBe("-$12.50");
  });
});

describe("price history", () => {
  it("keeps one point per second in ascending order", () => {
    let series = addPoint([], 10.1, 1);
    series = addPoint(series, 10.9, 2);
    series = addPoint(series, 9, 99);
    series = addPoint(series, 11, 3);
    expect(series).toEqual([
      { time: 10, value: 2 },
      { time: 11, value: 3 },
    ]);
  });

  it("remembers the first price since page load", () => {
    const one = applyPrices(emptyMarket, { AAPL: tick("AAPL", 100, 1) });
    const two = applyPrices(one, { AAPL: tick("AAPL", 110, 2) });
    expect(two.first.AAPL).toBe(100);
    expect(two.history.AAPL).toHaveLength(2);
  });
});
