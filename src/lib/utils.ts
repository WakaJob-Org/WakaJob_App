import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Joins class names and resolves Tailwind conflicts (the last one wins),
// e.g. cn('px-2', condition && 'px-4') -> 'px-4'.
export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}
