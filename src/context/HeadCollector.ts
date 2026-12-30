import { createContext } from 'react';
import type { Head } from '../utils/seo';

/** On the server: receives the page's <head> while it renders. */
export const HeadCollector = createContext<((head: Head) => void) | null>(null);
