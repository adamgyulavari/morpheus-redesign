import type { YoutubeVideo } from './youtube';

/**
 * Content types, modelled like future CMS collections (Payload / Sanity), not like page sections.
 * Items that appear on several pages live once in a collection and are referenced by id.
 *
 * Pages are not modelled here as fixed shapes: every page is a list of typed blocks (see "Pages &
 * blocks" at the bottom), so editors can build and rearrange pages in the CMS. Component text that
 * isn't page content (button labels, empty states, aria labels…) lives in the `UiStrings` dictionary.
 *
 * Conventions
 * - Dates are ISO calendar dates ("2026-10-03"), times "HH:mm", both in Europe/Budapest.
 * - `Emphasised` strings mark the highlighted part of a heading with *asterisks*.
 * - A `Paragraph` may contain "\n" for line breaks inside it (short-line stanzas).
 * - `href` is either a site route ("/kapcsolat#…", "#anchor") or an absolute URL.
 * - Content never contains placeholders; only UI strings do ("{count} előadás…"), filled in by code.
 */

export type ImageRef = { src: string; alt: string; width: number; height: number };
export type Paragraph = string;
export type Emphasised = string;
export type Link = { label: string; href: string };
/** Nav item; `match` lists extra routes on which it counts as the current page. */
export type NavItem = Link & { match?: string[] };
/** A label/value pair. `coursePrice` takes the value from a course's prices ("140 000 Ft-tól") instead of `value`. */
export type Fact = { label: string; value?: string; href?: string; coursePrice?: string };

// ── Productions & shows ─────────────────────────────────────────────────────

export type ProductionGroup = 'company' | 'students';
/** The students' plays, in two parts on the repertoire. */
export type ProductionSubgroup = 'classics' | 'own';

/** One line of the cast. `names` has more than one entry for alternating (double) casts. */
export type CastEntry = { role?: string; roleNote?: string; names: string[] };
export type Credit = { label: string; name: string };

export type Production = {
  id: string;
  slug: string;
  group: ProductionGroup;
  subgroup?: ProductionSubgroup;
  title: string;
  genre?: string;
  /** Shown next to the genre and under the title in show rows — the author, or e.g. "Hallgatói előadás". */
  byline: string;
  summary: string;
  /** Detail page: one-line hook under the title, and a heading above the description. */
  tagline?: string;
  descriptionHeading?: string;
  /** Detail page hero background; falls back to the first gallery photo, then the poster. */
  heroImage?: ImageRef;
  /** Muted looping background video for the detail page hero (heroImage is its still frame). */
  heroVideo?: string;
  /** Has its own page at /repertoar/[slug]/; otherwise "Bővebben" opens a popup with longDescription. */
  detailPage?: boolean;
  longDescription: Paragraph[];
  /** The "why come" points. */
  highlights?: { title: string; text: string }[];
  audienceQuotes?: { text: string; author?: string }[];
  videoUrl?: string;
  /** A personal invitation (e.g. the director's recommendation), with sound: uploaded (square) or on YouTube. */
  inviteVideo?:
    | { kind: 'file'; src: string; title: string; poster: ImageRef }
    | { kind: 'youtube'; youtube: YoutubeVideo; title: string };
  gallery?: ImageRef[];
  credits: Credit[];
  castLabel: string;
  cast: CastEntry[];
  note?: string;
  poster: ImageRef;
  /** SEO overrides; the detail page falls back to "<title> — <site>", the first sentence and the poster. */
  meta?: Partial<PageMeta>;
  /** ISO timestamp of the last edit (the sitemap's lastmod). */
  updatedAt: string;
};

export type Venue = {
  id: string;
  /** As lists show it: the hall (and its town), or the address (lib/venues: venueLabel). */
  name: string;
  /** Where there is little room. */
  shortName: string;
  /** The hall and its full address (e-mails, llms.txt). */
  place: string;
  /** The hall's own name, if it has one. */
  hall?: string;
  address: { postalCode?: string; city?: string; street?: string };
};

export type Show = {
  id: string;
  productionId: string;
  date: string;
  time: string;
  venueId: string;
  /** e.g. "Nyilvános főpróba" */
  label?: string;
  ticketUrl?: string;
  /** Free entry with registration (instead of tickets). */
  registrationUrl?: string;
  /** Practical notes for the audience, verbatim lines. */
  info?: string[];
  /** Teltház: ticked by hand for a show sold elsewhere; booked on the site, when its seats are gone. */
  soldOut: boolean;
  /** Booked on the site (Saját foglalás): its booking link's code, a ticket's price (0: free), what is left. */
  booking?: {
    code: string;
    price: number;
    /** Seats in price categories: the lowest and highest ticket price (`price` stays the show's own: 0 is a free show). */
    priceRange?: { min: number; max: number };
    state: 'open' | 'full' | 'closed';
    left: number;
    maxPerBooking: number;
    /** Numbered seats: booked on its seat page (also when free), not in the dialog. */
    seated: boolean;
  };
};

/** A show joined with what it references — the shape pages work with. */
export type ShowWithRelations = Show & {
  production: Production;
  venue: Venue;
  /** A production with its own page: that page on this date (lib/show-path). */
  path?: string;
};

// ── People ──────────────────────────────────────────────────────────────────

export type Review = {
  id: string;
  name: string;
  label: string;
  quote: string;
  fullText: Paragraph[];
  photo?: ImageRef;
};

export type Instructor = { id: string; name: string; role: string; bio: Paragraph[]; photo: ImageRef; order: number };

export type ContactPerson = { id: string; name: string; role: string; phone: string; photo?: ImageRef };

// ── Courses & events ────────────────────────────────────────────────────────

/** A course group open for sign-up on the site (courseGroups → "Jelentkezés a weboldalon"). */
export type CourseStart = {
  id: string;
  groupId: number;
  /** Public code: the checkout link's `csoport`. */
  code: string;
  title: string;
  /** First day, "YYYY-MM-DD". */
  date: string;
  /** From the group's weekly schedule (the first day's entry), when it has one. */
  startTime?: string;
  endTime?: string;
  signup: { state: 'open' | 'full' | 'notYet' | 'closed'; left: number | null; opensAt?: string; price?: string };
  /** Kezdő: sign-up with online payment (the group's switch and the site-wide one). */
  payOnline: boolean;
  options: PayChoice[];
};

export type SignupMode = 'external' | 'beginner' | 'professional';

export type PriceOption = {
  id: string;
  label: string;
  /** HUF */
  amount: number;
  /** Billing period for recurring fees, e.g. "hó" → "45 000 Ft / hó". */
  per?: string;
  note?: string;
  highlighted?: boolean;
};

/** A kezdő group's payment option (its sign-up's "Fizetési lehetőségek"). */
export type PayChoice = {
  id: string;
  label: string;
  /** HUF, all of it */
  amount: number;
  /** Paid in this many parts; online sign-up pays the first (amount ÷ installments). */
  installments: number;
  note?: string;
  highlighted?: boolean;
};

export type Course = {
  id: string;
  slug: string;
  title: string;
  /** Route of the course page, or the old site's URL until the page is rebuilt. */
  url: string;
  /** How people sign up: the external link, or on the site (lib/applications). */
  signupMode: SignupMode;
  /** Sign-up also without a group (none open, or none suits the applicant). */
  openWithoutGroup: boolean;
  signupUrl: string;
  /** e.g. "heti 1×2 óra" */
  rhythm: string;
  /** e.g. "20 alkalom (+2)" */
  length: string;
  /** Homepage offering card and /kepzesek comparison. */
  card: { badge: string; text: string; ctaLabel: string };
  starts: CourseStart[];
  /** Shown in the course comparison on /kepzesek, e.g. "felvételi meghallgatással". */
  admission: string;
  /** Courses with rolling enrolment announce a month instead of dated groups, e.g. "2026-09". */
  nextIntake?: string;
  prices: PriceOption[];
};

/** A Nyitott Műhely date (a `workshop` session) as the public page shows it. */
export type OpenWorkshopSession = {
  id: number;
  /** Public code: the checkout link (/fizetes?alkalom=…). */
  code: string;
  title: string;
  description?: string;
  /** Budapest day "YYYY-MM-DD" and clock times. */
  date: string;
  startTime: string;
  endTime: string;
  place?: string;
  price?: string;
  state:
    | { state: 'open'; needed: number; left: number | null }
    | { state: 'confirmed'; left: number | null }
    | { state: 'full' }
    | { state: 'cancelled' }
    | { state: 'closed' };
};

export type Workshop = {
  id: string;
  /** "Workshop" | "Tábor" — shown as the eyebrow. */
  kind: string;
  title: string;
  subtitle?: string;
  startDate: string;
  endDate: string;
  /** Daily hours, e.g. 10:00–17:00. */
  startTime: string;
  endTime: string;
  intro?: string;
  summary: string;
  leader?: { name: string; bio: Paragraph[] };
  closing?: string;
  signupUrl: string;
  image: ImageRef;
  gallery: ImageRef[];
};

export type TeamBuildingProgramme = {
  id: string;
  name: string;
  duration: string;
  venue: string;
  description: Paragraph[];
};

// ── Site ────────────────────────────────────────────────────────────────────

export type SiteSettings = {
  name: string;
  tagline: string;
  copyright: string;
  nav: NavItem[];
  headerCta: Link;
  /** `social: true` adds the Facebook/Instagram icons under the column's links. */
  footerColumns: { title: string; links: Link[]; social?: boolean }[];
  privacy: Link;
  terms: Link;
  contact: { email: string; address: string; primaryPersonId: string };
  /** `tixa`: the organiser page on the ticketing site (all our shows). */
  social: { facebook: string; instagram: string; tixa?: string };
  urls: { upcomingShows: string; repertoire: string };
  map: { embedUrl: string; directionsUrl: string; title: string };
  /** Settings of the production detail template (/repertoar/[slug]). */
  productionPage: { ctaBand: string };
  /** The share image of pages without their own (a media id). */
  shareImageId?: string;
};

/** A reusable call-to-action band (referenced by id from pages). */
export type CtaBand = {
  id: string;
  eyebrow: string;
  heading: Emphasised;
  text: string;
  primary: Link;
  secondary: Link;
};

/** Component text that is not page content (payload/ui-catalogue.ts); "{name}" is filled in by the components. */
export type { UiStrings } from '@/payload/ui-catalogue';

// ── Pages & blocks ──────────────────────────────────────────────────────────

/** Search engine / social sharing metadata. `image` is the Open Graph image (1200×630 crop). */
export type PageMeta = { title: string; description?: string; image?: ImageRef };

/**
 * A page: its route, the `<title>`/description, which frame it renders in, and its content as an
 * ordered list of blocks. `site` = header + footer; `minimal` = a narrow standalone column (/bio).
 */
export type Page = {
  /** The Pages document id (for the staff edit overlay). */
  id: string;
  /** Route, e.g. "/" or "/rolunk". */
  path: string;
  /** Short name, used where other pages link to this one (e.g. the course switcher). */
  title: string;
  meta: PageMeta;
  layout: 'site' | 'minimal';
  blocks: Block[];
  /** "Rejtve a keresők elől": noindex, left out of the sitemap and llms.txt. */
  noindex: boolean;
  /** ISO timestamp of the last edit (the sitemap's lastmod). */
  updatedAt: string;
};

/** Vertical space above/below a block: none, xs (24/48px), sm (40/64), md (48/88), lg (64/120). */
export type Space = 'none' | 'xs' | 'sm' | 'md' | 'lg';

/** Fields every block has. `anchor` becomes the section's id (for "#idopontok"-style links). */
type BlockBase = {
  anchor?: string;
  spacing?: { top?: Space; bottom?: Space };
  /** The block's row id in the page (for the staff edit overlay's "Blokk szerkesztése"). */
  blockId?: string;
};

type Section = { eyebrow: string; heading: Emphasised };

/** A text segment; with `href` it is a link. A paragraph is a list of segments. */
export type Segment = { text: string; href?: string };

export type HeroButton = Link & {
  variant?: 'primary' | 'outline';
  /** Only shown when the condition holds, e.g. the "Workshop" button while one is upcoming. */
  showIf?: 'upcomingWorkshops';
};

/** How the hero photo sits next to the text. */
export type HeroImageLayout = {
  /** landscape: sm / md / lg; portrait: a tall card */
  shape?: 'landscape' | 'portrait';
  size?: 'sm' | 'md' | 'lg';
  /** degrees, negative = counter-clockwise; phones use 60% of it */
  tilt?: number;
  /**
   * bottom: the photo sits at the bottom of a 440px area (heroes with long text);
   * top: the photo starts at the top and the area is only as tall as the photo (short heroes);
   * middle: a taller photo centred on the sun
   */
  position?: 'top' | 'middle' | 'bottom';
};

export type OfferingCardData = { badge: string; title: string; text: string; facts: Fact[]; cta: Link };

export type Block = BlockBase &
  // ── heroes
  (
    | {
        blockType: 'homeHero';
        keywords: string[];
        heading: Emphasised;
        lead: string;
        primaryCta: Link;
        secondaryCta: Link;
        /** Prints hanging on strings: the first two at the left, the third at the right (over the next show). */
        photos?: { photo: ImageRef; caption?: string }[];
        /** Card with the next show (if there is one). */
        nextShow?: boolean;
      }
    | {
        blockType: 'pageHero';
        heading: string;
        lead: string;
        image: ImageRef;
        layout?: HeroImageLayout;
        /** Segmented switch above the title linking sibling pages (by path); labels default to their titles. */
        switcher?: { label: string; pages: { path: string; label?: string }[] };
        facts?: Fact[];
        buttons?: HeroButton[];
        /** The repertoire filter chips (Mind / Társulati / Hallgatói). */
        repertoireFilter?: boolean;
      }
    // ── editorial
    | { blockType: 'ctaBand'; ctaBand: string }
    | { blockType: 'textSplit'; eyebrow: string; heading: Emphasised; size?: 'md' | 'xl'; text: string; facts?: Fact[] }
    | { blockType: 'statement'; eyebrow: string; heading: Emphasised; text: string }
    | {
        blockType: 'imageText';
        eyebrow: string;
        heading: Emphasised;
        quote?: string;
        paragraphs: Paragraph[];
        image: ImageRef;
      }
    | (Section & { blockType: 'linkCards'; cards: { eyebrow: string; title: string; href: string; text: string }[] })
    | (Section & { blockType: 'questions'; items: { title: string; text: string }[]; closing: Emphasised; cta: Link })
    | {
        blockType: 'faq';
        eyebrow?: string;
        heading: Emphasised;
        /** Each answer: its paragraphs, each a list of segments (text and links). */
        items: { question: string; answer: Segment[][] }[];
      }
    | (Section & { blockType: 'benefits'; text?: string; items?: string[] })
    | (Section & {
        blockType: 'curriculum';
        items: string[];
        bonus?: { eyebrow: string; heading: string; text: string };
        image: ImageRef;
      })
    | {
        blockType: 'featureCards';
        cards: { eyebrow: string; heading?: string; quote?: string; quoteSource?: string; text: string }[];
      }
    | (Section & {
        blockType: 'path';
        /** Numbered steps, or paragraphs (+ optional photo). */
        steps?: { kicker: string; title: string; text: string }[];
        paragraphs?: Paragraph[];
        image?: ImageRef;
      })
    | (Section & { blockType: 'checklist'; closing: string; items: string[] })
    | (Section & { blockType: 'steps'; steps: { title: string; text: string }[] })
    | (Section & { blockType: 'moodVideo'; text: string; link: Link; video: { youtubeId: string; title: string } })
    | { blockType: 'fullImage'; image: ImageRef }
    | { blockType: 'socialBand'; heading: string; link: Link }
    // ── driven by collections
    | (Section & { blockType: 'offerings'; instructorsLink: Link; cards: ({ course: string } | OfferingCardData)[] })
    | (Section & { blockType: 'reviews'; intro: string })
    | (Section & { blockType: 'instructorRow'; text: string; link: Link })
    | { blockType: 'instructorGrid' }
    | {
        blockType: 'upcomingShows';
        /** list: one list with a heading; byMonth: grouped under month headings. */
        variant: 'list' | 'byMonth';
        eyebrow?: string;
        heading?: string;
        /** Shown beside the heading on desktop and with the links below on phones. */
        headerLink?: Link;
        links: Link[];
      }
    | { blockType: 'nextShowBanner'; link: Link }
    | {
        blockType: 'repertoire';
        groups: (Omit<Section, 'eyebrow'> & {
          eyebrow?: string;
          group: ProductionGroup;
          intro?: string;
          subgroups?: { subgroup: ProductionSubgroup; heading: string; intro?: string }[];
        })[];
      }
    | (Section & { blockType: 'contactCard'; cta: Link })
    | (Section & {
        blockType: 'courseStarts';
        course: string;
        intro?: string;
        /** Rolling enrolment (no dated groups): how to enquire. */
        rolling?: { text: Segment[]; note?: string; inquiry: Link };
      })
    | (Section & { blockType: 'coursePrices'; course: string; intro?: string })
    | (Section & { blockType: 'courseCompare'; courses: string[] })
    | { blockType: 'upcomingWorkshops' }
    | (Section & { blockType: 'pastWorkshops'; limit: number })
    | (Section & { blockType: 'openWorkshopSessions'; intro: string; title: string; limit: number })
    | (Section & { blockType: 'programmes' })
    | (Section & { blockType: 'quoteRequest'; text: string; goals: string[]; image: ImageRef })
    | { blockType: 'contactPeople'; email: { eyebrow: string; heading: string } }
    | (Section & { blockType: 'location'; addressLines: string[]; text: string })
    | { blockType: 'legalDocument'; document: string }
    // ── link-in-bio
    | { blockType: 'bioIntro' }
    | { blockType: 'bioNextShow' }
    | { blockType: 'linkList'; links: Link[] }
    | { blockType: 'socialLinks' }
    | { blockType: 'contactFooter' }
  );

export type BlockType = Block['blockType'];
/** The block with the given `blockType`. */
export type BlockOf<T extends BlockType> = Extract<Block, { blockType: T }>;
