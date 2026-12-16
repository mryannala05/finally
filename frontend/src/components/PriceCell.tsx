"use client";

import { useEffect, useRef, useState } from "react";
import { price as formatPrice } from "@/lib/format";

export const FLASH_MS = 500;

export default function PriceCell({ value, testId }: { value: number | null; testId?: string }) {
  const previous = useRef(value);
  const [flash, setFlash] = useState("");

  useEffect(() => {
    const before = previous.current;
    previous.current = value;
    if (before == null || value == null || before === value) return;
    setFlash(value > before ? "flash-up" : "flash-down");
    const timer = setTimeout(() => setFlash(""), FLASH_MS);
    return () => clearTimeout(timer);
  }, [value]);

  return (
    <span data-testid={testId} className={`flash num inline-block px-1 ${flash}`}>
      {formatPrice(value)}
    </span>
  );
}
