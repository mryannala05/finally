import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RETRY_MS, usePriceStream } from "@/lib/usePriceStream";
import { tick } from "./fixtures";

class FakeSource {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 2;
  static instances: FakeSource[] = [];
  readyState = 0;
  onopen?: () => void;
  onerror?: () => void;
  onmessage?: (event: { data: string }) => void;
  close = vi.fn();
  constructor() {
    FakeSource.instances.push(this);
  }
}

beforeEach(() => {
  FakeSource.instances = [];
  vi.stubGlobal("EventSource", FakeSource);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("tracks the connection state and reopens a closed stream", () => {
  const { result } = renderHook(() => usePriceStream());
  const first = FakeSource.instances[0];
  expect(result.current.status).toBe("reconnecting");

  act(() => first.onopen?.());
  expect(result.current.status).toBe("connected");

  act(() => first.onmessage?.({ data: JSON.stringify({ AAPL: tick("AAPL", 191) }) }));
  expect(result.current.prices.AAPL.price).toBe(191);

  act(() => first.onerror?.());
  expect(result.current.status).toBe("reconnecting");

  first.readyState = FakeSource.CLOSED;
  act(() => first.onerror?.());
  expect(result.current.status).toBe("disconnected");

  act(() => vi.advanceTimersByTime(RETRY_MS));
  expect(FakeSource.instances).toHaveLength(2);
});
