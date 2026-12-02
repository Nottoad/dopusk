import type { ConnectorKind, FeatureArtKind, StepArtKind } from "@dopusk/ui/art";
import type { IconName } from "../icons.ts";

export type Locale = "en" | "ru";

/** A file or, with a trailing slash, a directory of the repository. */
export interface RepoLink {
  label: string;
  path: string;
}

export interface StepItem {
  art: StepArtKind;
  title: string;
  text: string;
}

export interface FeatureCard {
  art: FeatureArtKind;
  title: string;
  text: string;
}

export interface ConnectorCard {
  kind: ConnectorKind;
  title: string;
  badge: string;
  text: string;
}

export interface ScreenTab {
  id: string;
  icon: IconName;
  label: string;
  caption: string;
  file: string;
  alt: string;
}

export interface ScreenShowcase {
  id: string;
  eyebrow: string;
  title: string;
  lead: string;
  switcherLabel: string;
  screens: ScreenTab[];
}

export interface ArchLabels {
  ariaLabel: string;
  https: string;
  sql: string;
  oidc: string;
  browser: string;
  browserSub: string;
  api: string;
  apiSub: string;
  idp: string;
  idpSub: string;
  db: string;
  dbSub: string;
  dbNote: string;
  worker: string;
  workerSub: string;
  systems: string;
  systemsSub: string;
  systemsExamples: string;
  notify: string;
  notifySub: string;
}

export interface DeployOption {
  icon: IconName;
  title: string;
  text: string;
  link: RepoLink;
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
    how: string;
    screens: string;
    features: string;
    connectors: string;
    runs: string;
    install: string;
    docs: string;
    github: string;
  };
  hero: {
    eyebrow: string;
    title: string;
    lead: string;
    primary: string;
    secondary: string;
    status: string;
    artLabel: string;
    imageAlt: string;
  };
  how: {
    eyebrow: string;
    title: string;
    lead: string;
    steps: StepItem[];
  };
  showcases: {
    request: ScreenShowcase;
    approve: ScreenShowcase;
    control: ScreenShowcase;
  };
  features: {
    eyebrow: string;
    title: string;
    lead: string;
    cards: FeatureCard[];
  };
  connectors: {
    eyebrow: string;
    title: string;
    lead: string;
    items: ConnectorCard[];
  };
  runs: {
    eyebrow: string;
    title: string;
    lead: string;
    arch: ArchLabels;
    facts: string[];
    link: RepoLink;
  };
  install: {
    eyebrow: string;
    title: string;
    lead: string;
    standHeader: string;
    standNote: string;
    standCta: string;
    standLink: RepoLink;
    githubCta: string;
    options: DeployOption[];
  };
  docs: {
    title: string;
    note?: string;
    groups: { title: string; links: RepoLink[] }[];
  };
  footer: {
    license: string;
    copyright: string;
    github: string;
    security: string;
    privacy: string;
  };
  notFound: { title: string; text: string; home: string };
}
