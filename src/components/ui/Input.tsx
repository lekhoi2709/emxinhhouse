import { forwardRef, InputHTMLAttributes } from "react";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  uiSize?: "default" | "sm";
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className = "", uiSize = "default", ...props }, ref) => {
    const sizeClass = uiSize === "sm" ? "h-8 px-2.5 text-xs" : "h-9 px-3 text-xs";
    return (
      <input
        ref={ref}
        className={`w-full rounded-lg border border-border-strong/90 bg-surface text-foreground shadow-2xs outline-none transition-colors placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/15 disabled:cursor-not-allowed disabled:opacity-50 ${sizeClass} ${className}`}
        {...props}
      />
    );
  }
);

Input.displayName = "Input";
