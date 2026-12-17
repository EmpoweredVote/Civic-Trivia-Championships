import type { LocaleConfig } from './bloomington-in.js';

/**
 * Culver City, California locale configuration for civic trivia question generation.
 *
 * Researched and written 2026-12-17, three days after the council's annual reorganization.
 *
 * CRITICAL ACCURACY NOTES:
 *
 * - **CULVER CITY IS NOT LOS ANGELES.** It is its own incorporated charter city, entirely
 *   surrounded by the City of Los Angeles on most sides, with its own council, police
 *   department, fire department, bus system and school district. The single easiest error
 *   in this collection is attributing a Culver City institution to Los Angeles or the
 *   reverse. It is in Los Angeles COUNTY, which is a separate layer again.
 *
 * - **THERE IS NO SEPARATELY ELECTED MAYOR.** Five council members are elected AT LARGE to
 *   staggered four-year terms, and the council picks a Mayor and Vice Mayor from among its
 *   own members for a one-year term at its December reorganization. The mayoralty is a
 *   title the council confers on itself, not a seat anyone runs for. Never write a question
 *   implying voters elect the mayor directly, and never imply council members represent
 *   districts — Culver City has no council districts.
 *
 * - **TWO ADDRESSES THAT ARE NOT IN CULVER CITY.** Both carry Culver City mailing addresses
 *   and are routinely miscredited:
 *     * The **Museum of Jurassic Technology** (9341 Venice Blvd) is in the Palms district of
 *       the City of Los Angeles.
 *     * The **Ivy Substation** (9070 Venice Blvd), home of The Actors' Gang, is owned by the
 *       City of Los Angeles; Culver City's former Redevelopment Agency leased it.
 *   **Neither appears in this collection.** Do not "restore" them — a question placing
 *   either inside Culver City would be wrong, and the mailing address is what makes the
 *   error so easy. Culver City has plenty of genuinely-in-Culver-City landmarks.
 *
 * - **THE CITY'S OWN FACT SHEET IS STALE ON ELECTIONS.** culvercity.gov still says the
 *   council is "elected in April of even-numbered years" and the school board "in November
 *   of odd-numbered years". Both are out of date: Culver City's municipal elections are now
 *   consolidated into the **November even-year statewide general**, and the most recent one
 *   was **November 3, 2026**. Use November even years. The same fact sheet IS reliable on
 *   charter year (1947), area at incorporation (1.2 sq mi), the 42 annexations and the city
 *   flower (lantana).
 *
 * - **WIKIPEDIA'S GOVERNMENT SECTION IS STALE** as of this writing — it still lists Freddy
 *   Puza as mayor and Dan O'Brien on the council, both superseded on 2026-12-14. Officeholder
 *   facts here come from culvercity.gov's City Council Transition 2026 release and the live
 *   City Council page, not from Wikipedia.
 *
 * - **DO NOT WRITE A CONGRESSIONAL-DISTRICT QUESTION.** California's maps were redrawn under
 *   Proposition 50 and first used in the November 2026 general, so every pre-2026 source
 *   describing Culver City as split between the 36th and 37th districts is unverified against
 *   the new lines. The durable framing used here is that the city is split between two U.S.
 *   House districts, with no numbers and no names.
 *
 * - **TWO DIFFERENT "CULVER" FILM LOTS, AND THEY ARE CONSTANTLY CONFUSED:**
 *     * **The Culver Studios** (Washington Blvd) — founded by Thomas Ince in 1918, the one
 *       with the Colonial Revival Mansion; later DeMille, Pathé, RKO-Pathé, Selznick, Desilu,
 *       Laird; now owned by Hackman Capital Partners and occupied by Amazon MGM Studios.
 *     * **Sony Pictures Studios** (Washington Blvd at Overland) — the former Triangle/Goldwyn
 *       lot that became **MGM** in 1924 and Sony in the 1990s. This is where *The Wizard of
 *       Oz* was shot and where *Jeopardy!* and *Wheel of Fortune* tape.
 *   A third, **RKO Forty Acres**, was a backlot (Tara, Mayberry, Stalag 13), razed in 1976.
 *   A fourth, **Hal Roach Studios**, was demolished in 1963. Always name which lot you mean.
 *
 * - **The Mansion at The Culver Studios was never Tara.** Tara was built on the Forty Acres
 *   backlot. This is the single most common *Gone with the Wind* error.
 *
 * - **The oil field is mostly NOT in Culver City.** The Inglewood Oil Field sits largely in
 *   unincorporated Los Angeles County; only a portion falls inside the city, which is why
 *   Culver City could regulate only that portion.
 *
 * - ALL officeholder questions MUST have expiresAt set to the term end.
 * - Max ONE question per officeholder, counted by person.
 * - No addresses or phone numbers in answer options (quality rule).
 * - **No political party labels anywhere** — not in question text, options or explanations.
 * - **Explanations must NOT open with "According to ..."** — that opener is rejected by
 *   QuestionSchema (banned bank-wide 2026-09-29). Attribution belongs in source.url.
 *
 * CURRENT OFFICEHOLDERS (culvercity.gov, City Council Transition 2026, published
 * 2026-12-15; reorganization held 2026-12-14):
 * - Mayor: Bryan "Bubba" Fish — one-year title for 2027; rotated up from Vice Mayor
 * - Vice Mayor: Yasmine-Imani McMorrin — one-year title for 2027
 * - Council: Freddy Puza (2nd term, to 2030-12-09), Albert Vera (to 2028-12-11),
 *   Jeannine Wisnosky Stehlin (1st term, to 2030-12-09)
 * - Council seat terms: McMorrin, Vera and Fish expire 2028-12-11; Puza and Wisnosky
 *   Stehlin expire 2030-12-09 (dates as written to essentials.office_terms, migrations
 *   1955 and 1961, both applied and verified against production)
 * - City Manager: Odis Jones (appointed; selected by the council in December 2025)
 * - Dan O'Brien left the council on 2026-12-14 after serving 2022-2026, including as
 *   mayor in 2025. He is used ONLY as a distractor here, never as an answer.
 *
 * EXPIRING-TIER NOTE — READ BEFORE "FIXING" THE RATIO:
 * The city itself supports only SIX expiring officeholder questions (five council members
 * and the appointed city manager), because there are no district seats, no elected clerk
 * and no elected treasurer. Reaching the 15% floor at 100 questions therefore uses the
 * county/state tier plus six questions whose ANSWER is genuinely dated (largest employer
 * from the FY2024-25 ACFR, the studio's current tenant, transit ridership, district
 * enrollment). Those carry a review date rather than a term end, which is noted on each.
 * The tier is FRONT-LOADED: the two mayoral-title questions expire 2027-12-31, because the
 * title rotates every December. That is expected, not a defect — re-write those two after
 * the 2027 reorganization rather than deleting them.
 *
 * DELIBERATELY OMITTED (mid-transition or unverifiable — do not "restore"):
 * - **Chief of Police** — culvercitypd.gov lists an INTERIM chief (Troy Dunlap). Naming an
 *   interim appointee ships a name that expires immediately.
 * - **Fire Chief** — sources conflict between Kenneth Powell (appointed 2020) and an interim
 *   appointment. Unresolved, so omitted. The department's 1922 founding is used instead.
 * - **City Attorney** — a June 2026 county filing shows Carol A. Schwab, but the appointment
 *   date could not be confirmed from a city source.
 * - **CCUSD Board of Education members** — the board was on the November 2026 ballot and
 *   reorganized in December 2026; the post-reorganization roster is unconfirmed. Only the
 *   superintendent, confirmed on the state CDE district profile, is used.
 * - **U.S. Representatives** — see the Proposition 50 note above.
 * - **State legislators' successors** — Isaac Bryan (AD-55) and Lola Smallwood-Cuevas
 *   (SD-28) were both re-elected on 2026-11-03; those results were reported as called but
 *   are cited here as re-elections, not as certified canvass figures.
 */
export const culverCityCaConfig: LocaleConfig = {
  locale: 'culver-city-ca',
  name: 'Culver City, CA',
  collectionSlug: 'culver-city-ca',
  targetQuestions: 100,
  batchSize: 25,
  overshootFactor: 1.4,

  topicCategories: [
    {
      slug: 'culver-city-ca-city-government',
      name: 'City Government',
      description:
        'How Culver City governs itself: a charter city since 1947 running a council-manager form, with five council members elected AT LARGE to staggered four-year terms in November of even-numbered years. The council selects a Mayor and Vice Mayor from its own membership for one-year terms at its December reorganization, so no voter ever casts a ballot for mayor and no council member represents a district. Covers the appointed city manager, the offices of city clerk and city treasurer that the charter revision converted from elected to appointed, council meeting cadence, and WHO REPRESENTS Culver City at the county and state level (Los Angeles County Board of Supervisors 2nd District, State Assembly, State Senate). Officeholder questions must carry expiresAt. Never imply a directly elected mayor or a district-based council.',
    },
    {
      slug: 'culver-city-ca-founding-history',
      name: 'Founding & History',
      description:
        'The origin story: Tongva-Gabrielino homeland, the Mexican-era Rancho La Ballona of the Machado and Talamantes families and Rancho Rincon de los Bueyes, and Camp Latham on Ballona Creek in 1861. Harry Culver, born in Milford, Nebraska in 1880, announced his plan for the city in a 1913 speech at the California Club in Los Angeles; incorporation followed on September 20, 1917 after a 59-0 vote, with a population of about 530 and an area of 1.2 square miles. Also the city growing to roughly five square miles through 42 annexations, the 1940 flag ordinance, the "Heart of Screenland" seal, and the city\'s documented history as a sundown town whose lot sales carried racial covenants — state that history plainly and factually, without euphemism and without dwelling on it.',
    },
    {
      slug: 'culver-city-ca-studios-screenland',
      name: 'Studios & Screenland',
      description:
        'Why the seal reads "The Heart of Screenland". Four distinct lots, which must never be blurred together: The Culver Studios (Thomas Ince, 1918; the Colonial Revival Mansion; DeMille, Pathe, RKO-Pathe, Selznick, Desilu, Laird; Hackman Capital Partners today, occupied by Amazon MGM Studios); the Triangle/Goldwyn lot that became MGM in 1924 and Sony Pictures Studios in the 1990s, where The Wizard of Oz was shot and where Jeopardy! and Wheel of Fortune tape; RKO Forty Acres, the 28.5-acre backlot that held Tara, Mayberry and Stalag 13 before being razed in 1976; and Hal Roach Studios, "The Laugh Factory to the World", home of Laurel and Hardy and Our Gang, demolished in 1963. Also the Culver Hotel, which housed the actors who played the Munchkins. The Mansion was NEVER Tara. Always name the lot.',
    },
    {
      slug: 'culver-city-ca-landmarks-culture',
      name: 'Landmarks & Culture',
      description:
        'What stands in the city today: the six-story flatiron Culver Hotel of 1924 by Curlett and Beelman, on the National Register since 1997; the Streamline Moderne Culver Theatre of 1946-47, restored and reopened in 2004 as the Kirk Douglas Theatre under Center Theatre Group; the 1930 Helms Bakery, official baker of the 1932 Los Angeles Olympics, now the Helms Design District; the Wende Museum of the Cold War in the former 1949 National Guard Armory; the Veterans Memorial Building; the Culver Steps and Platform as recent downtown additions; and the Hayden Tract, where Eric Owen Moss designed more than thirty buildings with nicknames like Stealth, Pterodactyl and Waffle. Exclude the Museum of Jurassic Technology and the Ivy Substation — both are in the City of Los Angeles despite Culver City mailing addresses.',
    },
    {
      slug: 'culver-city-ca-local-services',
      name: 'Local Services',
      description:
        'What residents actually get from the city and its partners: Culver CityBus, founded March 3, 1928 and the oldest public transit bus system still operating in Los Angeles County, run by the city\'s own Transportation Department; the Metro E Line at Culver City station, which was the western terminus of the Expo Line from June 20, 2012 until the Santa Monica extension opened May 20, 2016; the Culver City Police Department and the Culver City Fire Department, founded 1922 and providing paramedic advanced life support; Culver City Unified School District, unified since 1949, with El Marino Language School\'s Spanish and Japanese immersion programs; the county-run Julian Dixon branch library; and the city parks system. Never put an address or phone number in an answer option.',
    },
    {
      slug: 'culver-city-ca-economy-development',
      name: 'Economy & Development',
      description:
        'A small city with an outsized employment base: Sony Pictures Entertainment, Apple, Westfield Culver City, Amazon Studios and TikTok all rank among the largest employers reported in the FY2024-25 Annual Comprehensive Financial Report, in a city of roughly 40,000 residents. Covers Hughes Aircraft, which moved to Culver City in 1940 and whose stock Howard Hughes donated to the Howard Hughes Medical Institute in 1953; the Fox Hills Mall of 1975 that became Westfield Culver City; the Culver Steps development by Hackman Capital Partners, which broke ground in November 2017 and reached full lease-up in 2023; and Platform, the 2016 retail development. Tie every employer ranking to the year it was reported.',
    },
    {
      slug: 'culver-city-ca-geography-environment',
      name: 'Geography & Environment',
      description:
        'Where Culver City sits and what shapes it: about 5.1 square miles at an elevation near 95 feet, bordered on most sides by the City of Los Angeles, with fifteen named neighborhoods including Fox Hills, Blair Hills, Carlson Park and Downtown. Ballona Creek runs northeast to southwest through the city to Santa Monica Bay, concrete-lined by the Army Corps of Engineers between 1935 and 1939, with a grade-separated bike path running to Marina del Rey. The Baldwin Hills rise to the southeast, holding the 57-acre Baldwin Hills Scenic Overlook state park and part of the Inglewood Oil Field, most of which lies in unincorporated county territory rather than in the city.',
    },
  ],

  // Target question counts per topic (sums to 100)
  topicDistribution: {
    'culver-city-ca-city-government': 22,
    'culver-city-ca-founding-history': 14,
    'culver-city-ca-studios-screenland': 22,
    'culver-city-ca-landmarks-culture': 14,
    'culver-city-ca-local-services': 12,
    'culver-city-ca-economy-development': 9,
    'culver-city-ca-geography-environment': 7,
  },

  officeholders: [
    // City — every expiring slot the city can honestly support. No districts, no elected
    // clerk, no elected treasurer, so this list is the whole of it.
    { name: 'Bryan "Bubba" Fish', role: 'Mayor (one-year title, 2027)', termEnd: '2027-12-31T00:00:00Z' },
    { name: 'Yasmine-Imani McMorrin', role: 'Vice Mayor (one-year title, 2027)', termEnd: '2027-12-31T00:00:00Z' },
    { name: 'Albert Vera', role: 'City Council (at-large)', termEnd: '2028-12-11T00:00:00Z' },
    { name: 'Freddy Puza', role: 'City Council (at-large)', termEnd: '2030-12-09T00:00:00Z' },
    { name: 'Jeannine Wisnosky Stehlin', role: 'City Council (at-large)', termEnd: '2030-12-09T00:00:00Z' },
    { name: 'Odis Jones', role: 'City Manager (appointed)', termEnd: '2028-12-31T00:00:00Z' },

    // County and state officials representing Culver City
    { name: 'Holly J. Mitchell', role: 'Los Angeles County Supervisor', district: '2nd District', termEnd: '2028-12-04T00:00:00Z' },
    { name: 'Isaac Bryan', role: 'State Assembly Member', district: '55th Assembly District', termEnd: '2028-12-07T00:00:00Z' },
    { name: 'Lola Smallwood-Cuevas', role: 'State Senator', district: '28th Senate District', termEnd: '2030-12-07T00:00:00Z' },

    // Education
    { name: 'Alfonso Jimenez', role: 'CCUSD Superintendent (appointed)', termEnd: '2029-06-30T00:00:00Z' },
  ],

  sourceUrls: [
    // Wikipedia — primary research base, all fetched and verified 2026-12-17
    'https://en.wikipedia.org/wiki/Culver_City,_California',
    'https://en.wikipedia.org/wiki/The_Culver_Studios',
    'https://en.wikipedia.org/wiki/Sony_Pictures_Studios',
    'https://en.wikipedia.org/wiki/RKO_Forty_Acres',
    'https://en.wikipedia.org/wiki/Hal_Roach_Studios',
    'https://en.wikipedia.org/wiki/Culver_Hotel',
    'https://en.wikipedia.org/wiki/Kirk_Douglas_Theatre',
    'https://en.wikipedia.org/wiki/Helms_Bakery',
    'https://en.wikipedia.org/wiki/Wende_Museum',
    'https://en.wikipedia.org/wiki/Harry_Culver',
    'https://en.wikipedia.org/wiki/Culver_CityBus',
    'https://en.wikipedia.org/wiki/Culver_City_station',
    'https://en.wikipedia.org/wiki/Ballona_Creek',
    'https://en.wikipedia.org/wiki/Baldwin_Hills_Scenic_Overlook',
    'https://en.wikipedia.org/wiki/Inglewood_Oil_Field',
    'https://en.wikipedia.org/wiki/Westfield_Culver_City',
    'https://en.wikipedia.org/wiki/Hughes_Aircraft_Company',
    'https://en.wikipedia.org/wiki/Culver_City_Unified_School_District',
    'https://en.wikipedia.org/wiki/The_Wizard_of_Oz_(1939_film)',

    // Official — city, department and state sources
    'https://www.culvercity.gov/News/City-Council-Transition-2026',
    'https://www.culvercity.gov/City-Hall/City-Council',
    'https://www.culvercity.gov/City-Hall/Departments/City-Manager',
    'https://www.culvercity.gov/Explore/About-Culver-City/Culver-City-Fact-Sheet',
    'https://www.culvercity.gov/City-Projects/The-Culver-Steps',
    'https://www.culvercityfd.gov/About-the-Department',
    'https://www.cde.ca.gov/sdprofile/details.aspx?cds=19644440000000',
    'https://mitchell.lacounty.gov/',
    'https://www.loc.gov/item/2017707853/',
  ],
};

/**
 * SOURCE NOTE — why culvercity.gov beats Wikipedia here, and where it does not.
 *
 * Culver City reorganized its council on 2026-12-14, three days before this collection was
 * written. Wikipedia had not caught up: it still named Freddy Puza as mayor and listed Dan
 * O'Brien, who left the council at that meeting. Every officeholder fact in this collection
 * therefore comes from the city's own City Council Transition 2026 release and the live
 * City Council page, both fetched 2026-12-17.
 *
 * The reverse is true of elections. The city's own Fact Sheet still describes April
 * even-year council elections and November odd-year school board elections, a schedule
 * California's consolidation requirements ended; the actual municipal election was held
 * November 3, 2026. Where the city contradicts itself, the election that demonstrably
 * happened wins.
 *
 * Term-end dates are not guesses. They were written to essentials.office_terms by
 * migrations 1955 and 1961 and verified against production on 2026-12-14 and 2026-12-16:
 * McMorrin, Vera and Fish to 2028-12-11; Puza and Wisnosky Stehlin to 2030-12-09, the
 * latter pair taken from the dates culvercity.gov publishes on the member pages.
 */
