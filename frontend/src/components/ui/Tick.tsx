"use client";

import { useState } from "react";

/** A count that rolls up when its value changes, never on first render (reduced motion: it just changes). */
export function Tick({ value, className = "" }: { value: number; className?: string }) {
  const [first] = useState(value);
  return (
    <span key={value} className={`${className} ${value !== first ? "tick" : ""}`}>
      {value.toLocaleString("en-CA")}
    </span>
  );
}
