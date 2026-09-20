import * as React from "react"
import { cn } from "cn"
import { ChevronDownIcon } from "lucide-react"

type NativeSelectProps = Omit<React.ComponentProps<"select">, "size"> & {
  size?: "sm" | "default" | "lg"
}

/**
 * Dark-theme native select. Option colors are forced in globals.css —
 * do not use Canvas/CanvasText or selection: utilities that wash out to white.
 */
function NativeSelect({
  className,
  size = "default",
  ...props
}: NativeSelectProps) {
  return (
    <div
      className={cn(
        "group/native-select relative w-full has-[select:disabled]:opacity-50",
        className
      )}
      data-slot="native-select-wrapper"
      data-size={size}
    >
      <select
        data-slot="native-select"
        data-size={size}
        className={cn(
          "h-10 w-full min-w-0 appearance-none rounded-lg border border-[var(--border)] bg-[#1e1e1e] py-1.5 pr-9 pl-3 text-sm text-[#f7f7f7] transition-colors outline-none",
          "hover:bg-[#2a2a2a]",
          "focus-visible:border-[var(--accent-pink)] focus-visible:ring-3 focus-visible:ring-[var(--accent-pink)]/40",
          "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
          "data-[size=sm]:h-8 data-[size=sm]:rounded-[min(var(--radius-md),10px)] data-[size=sm]:py-0.5 data-[size=sm]:text-xs",
          "data-[size=lg]:h-11 data-[size=lg]:text-base"
        )}
        {...props}
      />
      <ChevronDownIcon
        className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-[var(--muted-foreground)] select-none"
        aria-hidden="true"
        data-slot="native-select-icon"
      />
    </div>
  )
}

function NativeSelectOption({
  className,
  ...props
}: React.ComponentProps<"option">) {
  return (
    <option
      data-slot="native-select-option"
      className={cn("bg-[#1e1e1e] text-[#f7f7f7]", className)}
      {...props}
    />
  )
}

function NativeSelectOptGroup({
  className,
  ...props
}: React.ComponentProps<"optgroup">) {
  return (
    <optgroup
      data-slot="native-select-optgroup"
      className={cn("bg-[#1e1e1e] text-[#f7f7f7]", className)}
      {...props}
    />
  )
}

export { NativeSelect, NativeSelectOptGroup, NativeSelectOption }
