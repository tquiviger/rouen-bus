import { useEffect, useState } from "react";

/** `value` une fois qu'il n'a plus changé pendant `delayMs`. Vaut `value` au premier rendu. */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return settled;
}
