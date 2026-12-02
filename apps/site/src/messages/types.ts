export type Locale = "en" | "ru";

/** A file or, with a trailing slash, a directory of the repository. */
export interface RepoLink {
  label: string;
  path: string;
}

export interface Item {
  title: string;
  text: string;
}

/** Copy of one locale. Inline `code` in backticks is rendered in mono; everything else is text. */
export interface Messages {
  locale: Locale;
  path: string;
  ogLocale: string;
  languageName: string;
  meta: { title: string; description: string };
  skip: string;
  nav: {
    label: string;
    features: string;
    runs: string;
    install: string;
    docs: string;
    github: string;
  };
  hero: {
    title: string;
    lead: string;
    primary: string;
    secondary: string;
    status: string;
    imageAlt: string;
  };
  why: { title: string; items: Item[] };
  lifecycle: { title: string; steps: Item[] };
  features: { title: string; groups: { title: string; points: string[] }[] };
  connectors: { title: string; items: Item[] };
  runs: {
    title: string;
    lead: string;
    diagram: string;
    diagramLabel: string;
    facts: string[];
    link: RepoLink;
  };
  install: {
    title: string;
    stand: Item & { link: RepoLink };
    options: (Item & { link: RepoLink })[];
  };
  docs: { title: string; note?: string; groups: { title: string; links: RepoLink[] }[] };
  footer: {
    license: string;
    copyright: string;
    github: string;
    security: string;
    privacy: string;
  };
  notFound: { title: string; text: string; home: string };
}
