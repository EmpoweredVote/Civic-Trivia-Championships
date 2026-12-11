import type { LocaleConfig } from './bloomington-in.js';

/**
 * Vacaville, California locale configuration for civic trivia question generation.
 *
 * Researched and written 2026-12-10, two days after the new council was seated.
 *
 * CRITICAL ACCURACY NOTES:
 *
 * - **Vacaville is in SOLANO COUNTY, and the county seat is FAIRFIELD, not Vacaville.**
 *   County government (Board of Supervisors, Sheriff, District Attorney, Registrar of
 *   Voters) sits in Fairfield. Never attribute a county service to the city, and never
 *   call Vacaville the county seat.
 *
 * - **Vacaville is NOT part of the city of Fairfield, Vallejo or Sacramento**, and it is
 *   not a Sacramento suburb in any governmental sense. It is its own incorporated city
 *   roughly 35 miles from Sacramento and 55 miles from San Francisco.
 *
 * - **Six districts + a directly elected mayor = seven seats.** Council members are
 *   elected BY DISTRICT; only the mayor runs citywide. The city moved from at-large to
 *   district elections by Resolution No. 2018-043, first used in the 2020 general
 *   election. Districts 1/3/5 and Districts 2/4/6 alternate, each on four-year terms.
 *   Do not write a question implying council members run citywide.
 *
 * - **DISTRICT 3 IS VACANT as of 2026-12-10.** Michael Silva won the Solano County Board
 *   of Supervisors 4th District seat in November 2026, defeating outgoing Vacaville mayor
 *   John Carli. Under the city's vacancy rules the council has 60 days to appoint a
 *   replacement or call a special election. **Write NO question naming a District 3
 *   council member** until the seat is filled — the structural "60 days" question is the
 *   durable way to cover this.
 *
 * - **Do not confuse Vacaville's two state prisons.** California Medical Facility (opened
 *   1955) is the prison hospital, with the largest hospital among California prisons.
 *   California State Prison, Solano (opened August 1984) is a separate medium-security
 *   prison adjacent to it. Both are run by CDCR — they are STATE facilities, not city
 *   ones, and the city does not operate either.
 *
 * - **Nut Tree Airport is owned and operated by SOLANO COUNTY, not the city.**
 *
 * - **The Nut Tree has two lives.** The original roadside stand opened 1921 and ceased
 *   operations in 1996; the modern Nut Tree Plaza is a later retail redevelopment. Be
 *   explicit about which one a question means.
 *
 * - **Three tax measures on the November 2026 ballot all FAILED**: city Measure V
 *   (Vacaville Essential Services, 52.23% No), county Measure E (business license tax,
 *   62.31% No) and county Measure H (transient occupancy tax, 64.54% No). Measure V was a
 *   one-cent general sales tax. Do not describe any of them as having passed.
 *
 * - ALL officeholder questions MUST have expiresAt set to the term end.
 * - Max ONE question per officeholder, counted by person.
 * - No addresses or phone numbers in answer options (quality rule).
 * - **No political party labels anywhere** — not in question text, options or explanations.
 *   The certified results PDF carries a party column; strip it.
 * - **Explanations must NOT open with "According to ..."** — that opener is rejected by
 *   QuestionSchema (banned bank-wide 2026-09-29). Attribution belongs in source.url.
 *
 * CURRENT OFFICEHOLDERS (certified Solano County canvass, run date 2026-12-01; council
 * sworn in 2026-12-08):
 * - Mayor: Sarah Chapman (term ends 2030-12-10) — first woman and first Black mayor of
 *   Vacaville; won by 164 votes, 50.23% to 49.77%
 * - District 1: Roy Stockton (2028-12-12) — ran for mayor in 2026 and lost, keeps his seat
 * - District 2: Tom Chalk (2030-12-10) — unseated Gregory Ritchie II
 * - District 3: VACANT — see note above
 * - District 4: John Vogel (2030-12-10) — open seat vacated by Chapman
 * - District 5: Ted Fremouw (2028-12-12)
 * - District 6: Jeanette Wylie (2030-12-10) — re-elected
 * - City Manager: Savita Chaudhary (appointed May 2025; no fixed term)
 *
 * EXPIRING-TIER CEILING — READ BEFORE "FIXING" THE RATIO:
 * With District 3 vacant, the city itself supports only SEVEN expiring questions (mayor,
 * five seated council members, city manager). Reaching the 15% floor at 100 questions
 * required the `solano-county` topic, the same pattern bloomington-in (`monroe-county`)
 * and fremont-ca (`alameda-county`) already use. Do not manufacture officials to pad this
 * tier, and do not add a District 3 question until the appointment or special election
 * resolves.
 *
 * DELIBERATELY OMITTED (mid-transition or unverifiable — do not "restore"):
 * - Solano County Supervisor, District 4 — Michael Silva won in November 2026 but takes
 *   office in January 2027, while John M. Vasquez still holds the seat. The durable
 *   framing is the ELECTION RESULT, which is what this collection uses.
 * - Prison wardens (CSP-Solano, CMF) — turnover is frequent and sourcing is dated.
 * - Vacaville's vice mayor / mayor pro tem — chosen at the 2026-12-08 reorganization,
 *   unverified at time of writing.
 */
export const vacavilleCaConfig: LocaleConfig = {
  locale: 'vacaville-ca',
  name: 'Vacaville, CA',
  collectionSlug: 'vacaville-ca',
  targetQuestions: 100,
  batchSize: 25,
  overshootFactor: 1.4,

  topicCategories: [
    {
      slug: 'vacaville-ca-government-representation',
      name: 'Government & Representation',
      description:
        'How Vacaville governs itself: a directly elected mayor plus six council members elected by district, all on staggered four-year terms. Covers the 2018 move from at-large to district elections (first used in 2020), the alternating 1/3/5 and 2/4/6 election cycles, the appointed city manager who answers to the council, the 60-day rule for filling a mid-term council vacancy, and the November 2026 municipal election including Measure V. Officeholder questions here must carry expiresAt. Do not name a District 3 council member — the seat is vacant. Do not imply council members are elected citywide. This topic also covers WHO REPRESENTS Vacaville at the state and federal level (State Assembly, State Senate, U.S. House), which is why it is named for representation rather than for city government alone.',
    },
    {
      slug: 'vacaville-ca-founding-history',
      name: 'Founding & History',
      description:
        'The origin story: the Patwin people and the Ululato village on Ulatis Creek; the 44,000-acre Mexican land grant to Juan Manuel Cabeza Vaca and Juan Felipe Peña in 1842; the 1851 agreement deeding nine square miles to William McDaniel on condition the town be named for Vaca; incorporation on August 9, 1892; and the fruit-shipping boom under Leonard Buck from 1880. Also the black walnut Sallie Fox brought in 1859. Keep the land grant (1842), the founding agreement (1851) and incorporation (1892) clearly distinct — conflating them is the easiest error to make here.',
    },
    {
      slug: 'vacaville-ca-landmarks-culture',
      name: 'Landmarks & Culture',
      description:
        'Peña Adobe (built 1842, the oldest standing building in the city, California Historical Landmark No. 534, on the National Register since 1972) and its park, which holds the Mowers-Goheen Museum and the Jepson Memorial Garden. The Nut Tree in both its original (1921-1996) and redeveloped forms. The Vacaville Museum, the Vacaville Performing Arts Theatre, the Granizo centennial tile murals, Centennial Park and Lagoon Valley Park, and annual events such as Fiesta Days and the CreekWalk concerts. Always say which era of the Nut Tree a question means.',
    },
    {
      slug: 'vacaville-ca-local-services',
      name: 'Local Services',
      description:
        'What residents actually get: city water drawn from Lake Berryessa via the Putah South Canal, Delta water through the North Bay Aqueduct, and municipal groundwater wells; Vacaville Unified School District alongside Travis Unified and Dixon Unified at the edges; Solano Community College\'s Vacaville Center and its Biotechnology and Science Building; NorthBay VacaValley Hospital and Kaiser Permanente Vacaville; city police and fire; Vacaville City Coach and SolanoExpress buses; and the Fairfield-Vacaville Hannigan rail station, which despite the name is in Fairfield. Never put an address or phone number in an answer option.',
    },
    {
      slug: 'vacaville-ca-solano-county',
      name: 'Solano County',
      description:
        'The county layer above the city: a five-member Board of Supervisors seated in Fairfield, the county seat; the elected Sheriff and District Attorney; the Registrar of Voters who runs Vacaville\'s elections and certifies the canvass; the Solano County Board of Education; and the countywide Solano Community College district. Also county-owned Nut Tree Airport and the Solano County Water Agency, which is based in Vacaville and operates the Solano Project. Label every question here as COUNTY, never city — this topic exists to teach the distinction, not blur it.',
    },
    {
      slug: 'vacaville-ca-economy-development',
      name: 'Economy & Development',
      description:
        'Vacaville as a biotech town: Genentech, Kaiser Permanente and Amazon among the largest employers, plus the legacy of the ALZA plant. Retail at the Vacaville Premium Outlets and Nut Tree Plaza. Agriculture and food processing, including Mariani Packing. The city budget pressure that produced Measure V in 2026 and how a general tax differs from a special tax. Solano Community College\'s biomanufacturing bachelor\'s degree as workforce development. Keep employer rankings tied to the year they were reported.',
    },
    {
      slug: 'vacaville-ca-geography-environment',
      name: 'Geography & Environment',
      description:
        'Where Vacaville sits and what shapes it: the Vaca Mountains to the south and west, the Sacramento Valley to the north and east, Ulatis Creek through town, and 105-acre Lagoon Valley Lake as the only significant body of water in the city. A Mediterranean climate with summer highs routinely above 100 degrees. The August 2020 Hennessey Fire within the LNU Lightning Complex, which forced Vacaville evacuations and burned over 315,000 acres across five counties. Vernal pool habitat and the showy Indian clover at Lagoon Valley.',
    },
  ],

  // Target question counts per topic (sums to 100)
  topicDistribution: {
    'vacaville-ca-government-representation': 23,
    'vacaville-ca-founding-history': 13,
    'vacaville-ca-landmarks-culture': 16,
    'vacaville-ca-local-services': 14,
    'vacaville-ca-solano-county': 12,
    'vacaville-ca-economy-development': 12,
    'vacaville-ca-geography-environment': 10,
  },

  officeholders: [
    // City — all seven expiring slots the city can honestly support (District 3 vacant)
    { name: 'Sarah Chapman', role: 'Mayor', termEnd: '2030-12-10T00:00:00Z' },
    { name: 'Roy Stockton', role: 'City Council', district: 'District 1', termEnd: '2028-12-12T00:00:00Z' },
    { name: 'Tom Chalk', role: 'City Council', district: 'District 2', termEnd: '2030-12-10T00:00:00Z' },
    { name: 'John Vogel', role: 'City Council', district: 'District 4', termEnd: '2030-12-10T00:00:00Z' },
    { name: 'Ted Fremouw', role: 'City Council', district: 'District 5', termEnd: '2028-12-12T00:00:00Z' },
    { name: 'Jeanette Wylie', role: 'City Council', district: 'District 6', termEnd: '2030-12-10T00:00:00Z' },
    { name: 'Savita Chaudhary', role: 'City Manager (appointed)', termEnd: '2028-12-31T00:00:00Z' },

    // State and federal officials representing Vacaville
    { name: 'Lori D. Wilson', role: 'State Assembly Member', district: '11th Assembly District', termEnd: '2028-12-04T00:00:00Z' },
    { name: 'Christopher Cabaldon', role: 'State Senator', district: '3rd Senate District', termEnd: '2028-12-04T00:00:00Z' },
    { name: 'John Garamendi', role: 'U.S. Representative', district: '8th Congressional District', termEnd: '2029-01-03T00:00:00Z' },

    // Solano County and education
    { name: 'Tom Ferrara', role: 'Solano County Sheriff', termEnd: '2029-01-01T00:00:00Z' },
    { name: 'Krishna A. Abrams', role: 'Solano County District Attorney', termEnd: '2029-01-01T00:00:00Z' },
    { name: 'John H. Gardner', role: 'Solano County Registrar of Voters (appointed)', termEnd: '2028-12-31T00:00:00Z' },
    { name: 'Kathryn Kedarisetty', role: 'Solano County Board of Education', district: 'Trustee Area 6', termEnd: '2031-01-01T00:00:00Z' },
    { name: 'Tony Yang', role: 'Solano Community College Governing Board', district: 'Trustee Area 4', termEnd: '2031-01-01T00:00:00Z' },
    { name: 'Sasha Begell', role: 'Vacaville Unified School District Superintendent (appointed)', termEnd: '2029-06-30T00:00:00Z' },
  ],

  sourceUrls: [
    // Wikipedia — primary research base, all fetched and verified 2026-12-10
    'https://en.wikipedia.org/wiki/Vacaville,_California',
    'https://en.wikipedia.org/wiki/Nut_Tree',
    'https://en.wikipedia.org/wiki/Pe%C3%B1a_Adobe',
    'https://en.wikipedia.org/wiki/Nut_Tree_Airport',
    'https://en.wikipedia.org/wiki/California_Medical_Facility',
    'https://en.wikipedia.org/wiki/California_State_Prison,_Solano',
    'https://en.wikipedia.org/wiki/Solano_Community_College',
    'https://en.wikipedia.org/wiki/Vacaville_Unified_School_District',
    'https://en.wikipedia.org/wiki/Solano_County_Water_Agency',

    // Official — certified election results and county/city government
    'https://www.solanocounty.gov/official-election-results',
    'https://www.solanocounty.gov/government/board-supervisors',
    'https://www.solanocounty.gov/government/district-attorney',
    'https://www.cityofvacaville.gov/government/city-clerk/election-information',
    'https://www.cityofvacaville.gov/government/city-clerk/district-elections',
    'https://www.cityofvacaville.gov/government/utilities/water/water-supply',
    'https://www.usbr.gov/projects/index.php?id=234',
  ],
};

/**
 * SOURCE NOTE — why the certified PDF is cited so often.
 *
 * The November 3, 2026 results were taken from Solano County's Official Certified
 * Election Results (run date 2026-12-01), not from news coverage. Election-night and
 * mid-count reporting on the Vacaville mayoral race was actively wrong: Decision Desk
 * had Stockton ahead at 50.52% on November 4, and the lead changed hands more than once
 * before the canvass closed with Chapman up 164 votes. Any future revision of this
 * collection should go back to the canvass, not to a news archive.
 *
 * That same canvass is also the tiebreaker on the Sheriff and District Attorney terms:
 * neither office appeared anywhere on the 2026 ballot, which confirms the reporting that
 * both terms run to January 2029 and contradicts a secondary source claiming a 2026
 * sheriff election.
 */
