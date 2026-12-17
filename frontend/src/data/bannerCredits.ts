/**
 * Attribution registry for collection banner images.
 *
 * CC BY and CC BY-SA require the credit to be *visible* wherever the image is
 * used, which a repo-only note does not satisfy — hence the /credits page that
 * renders this list.
 *
 * Banners sourced from Empowered Vote's shared place-banner bucket
 * (`politician_photos/cities/…`, `…/states/…`) are curated and licence-checked
 * upstream; the canonical per-image registry lives in the comment block above
 * CURATED_LOCAL / STATE_PANORAMAS in the essentials repo's
 * `src/lib/buildingImages.js`. Entries copied here are marked `sharedBucket`.
 *
 * Collections added before this file exists have no recorded provenance and are
 * deliberately not listed rather than guessed at.
 */
export interface BannerCredit {
  /** Collection slug — resolves to /images/collections/<slug>.jpg */
  slug: string;
  /** Display name of the collection the banner belongs to */
  collection: string;
  /** Descriptive title of the photograph */
  title: string;
  author: string;
  license: string;
  licenseUrl: string;
  /** Page the image came from, for verification */
  sourceUrl: string;
  /** Whether the licence obliges us to display this credit */
  attributionRequired: boolean;
  /** Sourced from the Empowered Vote shared place-banner bucket */
  sharedBucket?: boolean;
}

export const BANNER_CREDITS: BannerCredit[] = [
  {
    slug: 'madison-wi',
    collection: 'Madison, WI',
    title: 'Skyline of Madison, Wisconsin — downtown across Lake Monona',
    author: 'John Benson',
    license: 'CC BY 2.5',
    licenseUrl: 'https://creativecommons.org/licenses/by/2.5/',
    sourceUrl:
      'https://commons.wikimedia.org/wiki/File:Skyline_of_Madison,_Wisconsin_(cropped).jpg',
    attributionRequired: true,
    sharedBucket: true,
  },
  {
    slug: 'milwaukee-wi',
    collection: 'Milwaukee, WI',
    title: 'Milwaukee Art Museum — Quadracci Pavilion at night',
    author: 'Dori',
    license: 'CC BY-SA 3.0 US',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/us/deed.en',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Milwaukee_Art_Museum_7043.jpg',
    attributionRequired: true,
  },
  {
    slug: 'wisconsin',
    collection: 'Wisconsin',
    title: 'Wisconsin State Capitol, aerial view',
    author: 'Wikideas1',
    license: 'CC0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    sourceUrl:
      'https://commons.wikimedia.org/wiki/File:Wisconsin_State_Capitol_Building_6.jpg',
    attributionRequired: false,
  },
  {
    slug: 'bend-or',
    collection: 'Bend, OR',
    title: 'Downtown Bend at sunrise, looking toward Pilot Butte',
    author: 'UpdateNerd',
    license: 'CC0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    sourceUrl:
      'https://commons.wikimedia.org/wiki/File:Downtown_Bend_-_view_of_Pilot_Butte.jpg',
    attributionRequired: false,
  },
  {
    slug: 'world-news',
    collection: 'World News',
    title: 'United Nations General Assembly Hall, New York',
    author: 'Mojnsen',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    sourceUrl:
      'https://commons.wikimedia.org/wiki/File:United_Nations_General_Assembly_2024.jpg',
    attributionRequired: true,
  },
  {
    slug: 'climate-change',
    collection: 'Climate Change',
    title: 'NOAA Mauna Loa Observatory, Hawaii — the Keeling Curve station',
    author: 'Forrest M. Mims III (NOAA Photo Library)',
    license: 'Public domain',
    licenseUrl: 'https://www.noaa.gov/information-technology/copyright-usage',
    sourceUrl:
      'https://commons.wikimedia.org/wiki/File:Pl23_wea03453_-_Mauna_Loa_Observatory_in_2006.jpg',
    attributionRequired: false,
  },
  {
    slug: 'vacaville-ca',
    collection: 'Vacaville, CA',
    title: 'Peña Adobe, Vacaville — built 1842, the city’s oldest standing building',
    author: 'Brian Irwin',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    sourceUrl:
      'https://commons.wikimedia.org/wiki/File:Pena_Adobe_-_Vacaville,_CA.JPG',
    attributionRequired: true,
  },
  {
    slug: 'culver-city-ca',
    collection: 'Culver City, CA',
    title: 'Culver Theater, Culver City — the neon marquee in 1977',
    author: 'John Margolies',
    license: 'Public domain (no known restrictions)',
    licenseUrl: 'https://www.loc.gov/rr/print/res/723_marg.html',
    sourceUrl: 'https://www.loc.gov/item/2017707853/',
    attributionRequired: false,
  },
];

/** Credits the licence obliges us to display. */
export const REQUIRED_CREDITS = BANNER_CREDITS.filter(c => c.attributionRequired);
