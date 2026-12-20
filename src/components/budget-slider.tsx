"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { MAX_HOURS } from "@/plan";

type Props = {
  value: number;
  max: number;
  set: (value: number) => void;
  label?: string;
};

/** Бюджет: кнопки, числовое поле и ползунок; все три держат одно значение. */
export function BudgetSlider({
  value,
  max,
  set,
  label = "Часы бюджета",
}: Props) {
  const [text, setText] = useState(String(value));
  const [seen, setSeen] = useState(value);

  // Внешнее значение (ползунок, сравнение сценариев) — подхватываем при рендере.
  if (seen !== value) {
    setSeen(value);
    setText(String(value));
  }

  const clamp = (next: number) => {
    if (!Number.isFinite(next)) return setText(String(value));
    const rounded = Math.round(next);
    if (rounded < 1 || rounded > MAX_HOURS) return setText(String(value));
    setText(String(rounded));
    if (rounded !== value) set(rounded);
  };

  const upper = Math.max(max, value);

  return (
    <>
      <div className="row budget">
        <button
          type="button"
          aria-label="Уменьшить бюджет"
          disabled={value <= 1}
          onClick={() => set(Math.max(1, value - 1))}
        >
          <Minus />
        </button>
        <label className="budget-field">
          <input
            aria-label={label}
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_HOURS}
            step={1}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onBlur={() => clamp(Number(text.replace(",", ".")))}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                clamp(Number(text.replace(",", ".")));
                event.currentTarget.blur();
              }
              if (event.key === "Escape") {
                setText(String(value));
                event.currentTarget.blur();
              }
            }}
            style={{ width: `${Math.max(2, String(value).length + 1)}ch` }}
          />{" "}
          ч
        </label>
        <button
          type="button"
          aria-label="Увеличить бюджет"
          disabled={value >= MAX_HOURS}
          onClick={() => set(Math.min(MAX_HOURS, value + 1))}
        >
          <Plus />
        </button>
      </div>
      <input
        aria-label="Ползунок бюджета"
        type="range"
        min={1}
        max={upper}
        step={1}
        value={value}
        onChange={(event) => set(Number(event.target.value))}
        style={{
          background: `linear-gradient(to right, var(--blue) ${
            ((value - 1) / Math.max(1, upper - 1)) * 100
          }%, #e7eaf2 0)`,
        }}
      />
    </>
  );
}
