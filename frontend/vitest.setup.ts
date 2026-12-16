import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Canvas charts cannot run in jsdom.
vi.mock("lightweight-charts", () => {
  const series = { setData: vi.fn(), update: vi.fn(), applyOptions: vi.fn() };
  const chart = {
    addSeries: () => series,
    remove: vi.fn(),
    applyOptions: vi.fn(),
    timeScale: () => ({ fitContent: vi.fn() }),
  };
  return { createChart: () => chart, AreaSeries: {}, ColorType: { Solid: "solid" } };
});

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

Element.prototype.scrollTo ??= () => {};

afterEach(cleanup);
