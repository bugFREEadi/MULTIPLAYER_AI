import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type SegmentedOption<T extends string> = {
  value: T;
  label: ReactNode;
  hint?: string;
};

/**
 * Joined toggle segments for a single choice. Selection is exposed through
 * `aria-pressed` and `data-active="true"` on the selected segment.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onValueChange,
  disabled,
  size = "default",
  itemTestId,
  className,
  ...props
}: {
  options: readonly SegmentedOption<T>[];
  value: T | null;
  onValueChange: (value: T) => void;
  disabled?: boolean;
  size?: "default" | "sm";
  itemTestId?: (value: T) => string;
} & Omit<ComponentProps<"div">, "onChange">) {
  return (
    <div
      role="group"
      data-slot="segmented-control"
      data-size={size}
      className={cn("segmented", className)}
      {...props}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            className="segmented-item"
            data-testid={itemTestId?.(option.value)}
            data-active={selected ? "true" : undefined}
            aria-pressed={selected}
            disabled={disabled}
            title={option.hint}
            onClick={() => onValueChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
