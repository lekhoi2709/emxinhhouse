import { forwardRef, InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  uiSize?: "default" | "sm";
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, uiSize = "default", ...props }, ref) => {
    return (
      <input
        ref={ref}
        className={cn(
          "w-full rounded-lg border border-border-strong/90 bg-surface text-xs text-foreground shadow-2xs outline-none transition-colors placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/15 disabled:cursor-not-allowed disabled:opacity-50",
          uiSize === "sm" ? "h-8 px-2.5" : "h-9 px-3",
          className
        )}
        {...props}
      />
    );
  }
);

Input.displayName = "Input";
