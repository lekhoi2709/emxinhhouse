import { forwardRef, SelectHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  uiSize?: "default" | "sm";
}

/**
 * shadcn/ui-styled Select with appearance-none + custom chevron icon so height
 * matches Input and Button pixel-for-pixel across macOS WebKit and Windows.
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, uiSize = "default", children, ...props }, ref) => {
    return (
      <div className="relative w-full">
        <select
          ref={ref}
          className={cn(
            "w-full appearance-none rounded-lg border border-border-strong/90 bg-surface text-xs text-foreground shadow-2xs outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/15 disabled:cursor-not-allowed disabled:opacity-50",
            uiSize === "sm" ? "h-8 pl-2.5 pr-7" : "h-9 pl-3 pr-8",
            className
          )}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
          strokeWidth={1.75}
        />
      </div>
    );
  }
);

Select.displayName = "Select";
