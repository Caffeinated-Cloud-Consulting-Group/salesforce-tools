export interface SiteConfig {
  origin: string;
  mainSiteUrl: string;
  contactUrl: string;
  repoUrl: string;
  orgName: string;
  orgShortName: string;
  brandWordmark: string;
  collectionName: string;
  ogImagePath: string;
  ogImageAlt: string;
  orgLogoPath: string;
  headerLogoPath: string;
  ctaButtonLabel: string;
  relatedHeading: string;
  relatedAllLabel: string;
  footerCopyright: string;
  footerNote: string;
}

export interface PageManifestEntry {
  key: string;
  slug: string;
  outFile: string;
  template: string;
  indexable: boolean;
  lastmod: string | null;
  widgetKey: 'cron' | 'id' | 'dates' | null;
  widgetHostId: string | null;
  bundle: string | null;
  toolHeading?: string;
  navLabel: string | null;
  title: string;
  description: string | null;
  h1: string;
  introHtml: string;
  noscriptHtml?: string;
  breadcrumbName: string | null;
  cardTitle?: string;
  cardDescriptionHtml?: string;
  cardLinkLabel?: string;
  ctaText: string | null;
}

export const SITE: SiteConfig;
export const PAGES: ReadonlyArray<PageManifestEntry>;
export const TOOL_PAGES: ReadonlyArray<PageManifestEntry>;
export const INDEXABLE_PAGES: ReadonlyArray<PageManifestEntry>;
