/**
 * A seat map: one hall's seats, drawn in its own coordinates. Plain data (JSON), no framework:
 * a venue holds one, a seated show a frozen copy (with its own colors and price categories). Positions are explicit per seat, so drawing, "best seats" and the view from a seat
 * all work from the same numbers.
 */

export const SEAT_MAP_VERSION = 1;

export type SeatMap = {
  version: typeof SEAT_MAP_VERSION;
  /** The drawing's size, in map units (the seats' coordinates are in the same units). */
  width: number;
  height: number;
  /** A seat's width and height in map units (default 22). */
  seatSize?: number;
  sections: SeatSection[];
  seats: Seat[];
  /** The stage, the entrance…: drawn only. The stage (if any) is also where "close" and "central" are measured from. */
  shapes?: SeatShape[];
  /** Free text on the drawing, e.g. "ERKÉLY". */
  labels?: SeatLabel[];
  /** Colors; anything missing comes from DEFAULT_THEME. */
  theme?: Partial<SeatTheme>;
  /** Price categories (a show's, lib/seating/categories): a seat's `category` points to one; its colors replace the free seat's. */
  categories?: SeatCategory[];
};

export type SeatSection = {
  /** Stable, used in seat ids: "fsz-bal". */
  id: string;
  /** Shown to people: "Földszint bal". */
  name: string;
  /** A balcony is ranked after the floor and seen from above. Default "floor". */
  level?: 'floor' | 'balcony';
};

export type Seat = {
  /** Stable and unique in the map: tickets and reservations hold it. */
  id: string;
  section: string;
  /** The row's and the seat's names as written in the hall ("12", "B7"). */
  row: string;
  seat: string;
  /** The seat's top-left corner. */
  x: number;
  y: number;
  category?: string;
};

export type SeatShape = {
  kind: 'stage' | 'entrance' | 'other';
  label?: string;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type SeatLabel = { text: string; x: number; y: number };

export type SeatCategory = {
  id: string;
  name: string;
  /** A ticket's price there (Ft); the show's own price for seats without a category. */
  price?: number;
  color?: string;
  outline?: string;
};

export type SeatTheme = {
  /** A free seat (no category, or one without colors). */
  free: string;
  freeOutline: string;
  freeText: string;
  /** The buyer's own seats. */
  selected: string;
  selectedText: string;
  /** Sold or held by someone else. */
  taken: string;
  takenText: string;
  /** Not for sale (blocked): drawn striped with `unavailableStripe`. */
  unavailable: string;
  unavailableStripe: string;
  /** The ring when pointing at a seat: never mistaken for a selection. */
  hover: string;
  stage: string;
  stageText: string;
};

/** The agreed defaults (light green free, orange yours, grey taken). */
export const DEFAULT_THEME: SeatTheme = {
  free: '#d7edd3',
  freeOutline: '#4f8a4a',
  freeText: '#2d5a29',
  selected: '#b8472a',
  selectedText: '#f7f1e8',
  taken: '#c4c4c4',
  takenText: '#6b6b6b',
  unavailable: '#c4c4c4',
  unavailableStripe: '#ececec',
  hover: '#10292c',
  stage: '#0b3a3f',
  stageText: '#f7f1e8',
};

export const themeOf = (map: Pick<SeatMap, 'theme'>): SeatTheme => ({ ...DEFAULT_THEME, ...map.theme });

/** What the picker asks for: the place to look for seats. */
/** `cheap`: the lowest price (seats in price categories), the best of those. */
export type Wish = 'best' | 'cheap' | 'near' | 'centre' | 'aisle' | 'balcony';
export const WISHES: readonly Wish[] = ['best', 'cheap', 'near', 'centre', 'aisle', 'balcony'];
