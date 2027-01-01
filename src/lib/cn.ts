import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Combines conditional class names with `clsx` and resolves Tailwind CSS conflicts
 * cleanly via `tailwind-merge` (e.g. `cn("px-3", "pl-8")` -> `"px-3 pl-8"`,
 * `cn("p-5", "p-0")` -> `"p-0"`).
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
