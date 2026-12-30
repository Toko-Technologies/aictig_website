// Types for demo data
export interface Policy {
  id: string;
  title: string;
  country: string;
  countryCode: string;
  region: string;
  /** null when AICTiG has not given the document a year. */
  year: number | null;
  type: string;
  level: 'national' | 'regional' | 'continental' | 'international';
  organization?: string; // Display label: 'African Union', 'ECOWAS', 'SADC', etc.
  organizationKey?: string; // Lookup key: 'au', 'ecowas', 'sadc', etc.
  languages: string[];
  /** No language was given; `languages` is only the default. */
  languageUnknown?: boolean;
  summary: string;
  themes: string[];
  fileUrl: string;
  tags: string[];
  /** Another document has the same title. */
  sharedTitle?: boolean;
  /** When the entry was last changed (ISO date and time). */
  updatedAt?: string;
}

export interface Publication {
  id: string;
  title: string;
  slug: string;
  authors: string[];
  /** Publication date (ISO), when known more exactly than the year. */
  date?: string;
  updatedAt?: string;
  year: number;
  type: string;
  abstract: string;
  content: string;
  fileUrl: string;
  cover: string;
  tags: string[];
}

export interface Country {
  name: string;
  iso2: string;
  region: string;
}

export interface Theme {
  id: string;
  label: string;
  icon: string;
}

export interface NewsArticle {
  id: string;
  title: string;
  slug: string;
  date: string;
  updatedAt?: string;
  excerpt: string;
  body: string;
  image: string;
  author: string;
  tags: string[];
}

export interface GalleryImage {
  id: string;
  title: string;
  image: string;
  caption: string;
  date: string;
  country: string;
}


