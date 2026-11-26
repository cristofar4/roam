/* ROAM: sample data. Fares are illustrative, in Nigerian naira (NGN),
   per adult, return, economy, taxes included. */

window.ROAM = window.ROAM || {};

/* code, city, airport, country, UTC offset (Dec), lat, lon */
ROAM.AIRPORTS = [
  ['LOS', 'Lagos', 'Murtala Muhammed Intl', 'Nigeria', 1, 6.58, 3.32],
  ['ABV', 'Abuja', 'Nnamdi Azikiwe Intl', 'Nigeria', 1, 9.01, 7.26],
  ['PHC', 'Port Harcourt', 'Port Harcourt Intl', 'Nigeria', 1, 5.01, 6.95],
  ['KAN', 'Kano', 'Mallam Aminu Kano Intl', 'Nigeria', 1, 12.05, 8.52],
  ['ACC', 'Accra', 'Kotoka Intl', 'Ghana', 0, 5.61, -0.17],
  ['NBO', 'Nairobi', 'Jomo Kenyatta Intl', 'Kenya', 3, -1.32, 36.93],
  ['JNB', 'Johannesburg', 'O. R. Tambo Intl', 'South Africa', 2, -26.14, 28.24],
  ['CPT', 'Cape Town', 'Cape Town Intl', 'South Africa', 2, -33.97, 18.6],
  ['CAI', 'Cairo', 'Cairo Intl', 'Egypt', 2, 30.12, 31.41],
  ['CMN', 'Casablanca', 'Mohammed V Intl', 'Morocco', 1, 33.37, -7.59],
  ['RAK', 'Marrakech', 'Marrakech Menara', 'Morocco', 1, 31.61, -8.04],
  ['ADD', 'Addis Ababa', 'Bole Intl', 'Ethiopia', 3, 8.98, 38.8],
  ['ZNZ', 'Zanzibar', 'Abeid Amani Karume Intl', 'Tanzania', 3, -6.22, 39.22],
  ['LHR', 'London', 'Heathrow', 'United Kingdom', 0, 51.47, -0.45],
  ['LGW', 'London', 'Gatwick', 'United Kingdom', 0, 51.15, -0.19],
  ['CDG', 'Paris', 'Charles de Gaulle', 'France', 1, 49.01, 2.55],
  ['AMS', 'Amsterdam', 'Schiphol', 'Netherlands', 1, 52.31, 4.76],
  ['FRA', 'Frankfurt', 'Frankfurt am Main', 'Germany', 1, 50.03, 8.57],
  ['LIS', 'Lisbon', 'Humberto Delgado', 'Portugal', 0, 38.77, -9.13],
  ['MAD', 'Madrid', 'Adolfo Suárez Barajas', 'Spain', 1, 40.47, -3.56],
  ['FCO', 'Rome', 'Fiumicino', 'Italy', 1, 41.8, 12.25],
  ['NAP', 'Naples', 'Naples Intl (Amalfi Coast)', 'Italy', 1, 40.88, 14.29],
  ['JTR', 'Santorini', 'Santorini (Thira)', 'Greece', 2, 36.4, 25.48],
  ['DBV', 'Dubrovnik', 'Dubrovnik', 'Croatia', 1, 42.56, 18.27],
  ['IST', 'Istanbul', 'Istanbul Airport', 'Türkiye', 3, 41.26, 28.74],
  ['NAV', 'Cappadocia', 'Nevşehir Kapadokya', 'Türkiye', 3, 38.77, 34.53],
  ['KEF', 'Reykjavík', 'Keflavík Intl', 'Iceland', 0, 63.99, -22.62],
  ['DXB', 'Dubai', 'Dubai Intl', 'United Arab Emirates', 4, 25.25, 55.36],
  ['DOH', 'Doha', 'Hamad Intl', 'Qatar', 3, 25.27, 51.61],
  ['MLE', 'Malé', 'Velana Intl (Maldives)', 'Maldives', 5, 4.19, 73.53],
  ['KIX', 'Osaka', 'Kansai Intl (for Kyoto)', 'Japan', 9, 34.43, 135.24],
  ['HND', 'Tokyo', 'Haneda', 'Japan', 9, 35.55, 139.78],
  ['JFK', 'New York', 'John F. Kennedy Intl', 'United States', -5, 40.64, -73.78],
  ['ATL', 'Atlanta', 'Hartsfield-Jackson', 'United States', -5, 33.64, -84.43],
  ['IAH', 'Houston', 'George Bush Intercontinental', 'United States', -6, 29.99, -95.34],
  ['YYZ', 'Toronto', 'Pearson Intl', 'Canada', -5, 43.68, -79.63],
  ['YYC', 'Calgary', 'Calgary Intl (for Banff)', 'Canada', -7, 51.13, -114.01],
  ['GRU', 'São Paulo', 'Guarulhos', 'Brazil', -3, -23.43, -46.47]
].map(function (a) {
  return { code: a[0], city: a[1], name: a[2], country: a[3], tz: a[4], lat: a[5], lon: a[6] };
});

/* Hubs used to build one-stop itineraries */
ROAM.HUBS = ['CDG', 'AMS', 'IST', 'DXB', 'DOH', 'ADD', 'CMN', 'NBO', 'JNB', 'FRA', 'LHR', 'MAD'];

/* Routes with a nonstop service from Lagos in this sample */
ROAM.DIRECT_FROM_LOS = ['ABV', 'PHC', 'KAN', 'ACC', 'NBO', 'JNB', 'CAI', 'ADD', 'LHR', 'LGW', 'CDG', 'AMS', 'FRA', 'IST', 'DXB', 'DOH', 'JFK', 'ATL', 'IAH', 'CMN'];

/* Views from the hero window */
ROAM.VIEWS = [
  { city: 'CAPE TOWN', name: 'Cape Town', code: 'CPT', img: 'assets/img/win-capetown.webp', glow: '#ffb36b', ngn: 985000,
    alt: 'Aerial view of Cape Town with Table Mountain behind the city and the stadium by the sea' },
  { city: 'DUBAI', name: 'Dubai', code: 'DXB', img: 'assets/img/win-dubai.webp', glow: '#4fc3ff', ngn: 890000,
    alt: 'Aerial view of the Burj Al Arab on the Dubai coast with the Palm Jumeirah beyond' },
  { city: 'MALDIVES', name: 'the Maldives', code: 'MLE', img: 'assets/img/win-maldives.webp', glow: '#2fe0cf', ngn: 1860000,
    alt: 'Overwater villas on a winding jetty above a turquoise lagoon in the Maldives' },
  { city: 'SANTORINI', name: 'Santorini', code: 'JTR', img: 'assets/img/win-santorini.webp', glow: '#7aa8ff', ngn: 1420000,
    alt: 'Blue-domed churches above the caldera in Santorini' },
  { city: 'DUBROVNIK', name: 'Dubrovnik', code: 'DBV', img: 'assets/img/win-dubrovnik.webp', glow: '#ff9a5c', ngn: 1290000,
    alt: 'Aerial view of Dubrovnik old town and its harbour on the Adriatic' },
  { city: 'LONDON', name: 'London', code: 'LHR', img: 'assets/img/win-london.webp', glow: '#ffd08a', ngn: 1320000,
    alt: 'Aerial view of the Thames winding past Tower Bridge in London' }
];

/* Destination cards by tab */
ROAM.DESTINATIONS = {
  city: [
    { name: 'Lisbon', code: 'LIS', img: 'd-lisbon', tag: 'Colour around every corner', ngn: 1180000, alt: 'A yellow vintage tram on a sunny Lisbon street' },
    { name: 'Kyoto', code: 'KIX', img: 'd-kyoto', tag: 'Lanterns, temples and slow mornings', ngn: 2350000, alt: 'A stone lane in Kyoto leading to the Yasaka pagoda at dusk' },
    { name: 'Paris', code: 'CDG', img: 'd-paris', tag: 'Long lunches, longer evenings', ngn: 1240000, alt: 'The Eiffel Tower above the Seine at dusk' },
    { name: 'New York', code: 'JFK', img: 'd-newyork', tag: 'A new story on every block', ngn: 1690000, alt: 'Midtown Manhattan skyline with the Empire State Building' }
  ],
  coast: [
    { name: 'Cape Town', code: 'CPT', img: 'd-capetown', tag: 'Mountains that run into the sea', ngn: 985000, alt: 'Mountains rising above a turquoise bay on the Cape Town coast' },
    { name: 'Santorini', code: 'JTR', img: 'd-santorini', tag: 'Whitewashed cliffs above endless blue', ngn: 1420000, alt: 'White houses of Oia on the cliffs above the sea in Santorini' },
    { name: 'Amalfi Coast', code: 'NAP', img: 'd-amalfi', tag: 'Lemon groves and cliffside villages', ngn: 1310000, alt: 'Pastel houses stacked on the cliffs of the Amalfi Coast' },
    { name: 'Maldives', code: 'MLE', img: 'd-maldives', tag: 'Your villa sits on the lagoon', ngn: 1860000, alt: 'Overwater villas on a turquoise lagoon in the Maldives' }
  ],
  weekend: [
    { name: 'Dubai', code: 'DXB', img: 'd-dubai', tag: 'Desert sunsets and skyline nights', ngn: 890000, alt: 'Dubai skyline with the Burj Khalifa at sunset' },
    { name: 'Marrakech', code: 'RAK', img: 'd-marrakech', tag: 'Souks, riads and Atlas views', ngn: 1050000, alt: 'The Koutoubia minaret in Marrakech with the snow-capped Atlas Mountains behind' },
    { name: 'Istanbul', code: 'IST', img: 'd-istanbul', tag: 'Two continents in one weekend', ngn: 940000, alt: 'Galata Tower above the rooftops of Istanbul' },
    { name: 'Cairo', code: 'CAI', img: 'd-cairo', tag: 'Stand where the pharaohs built', ngn: 720000, alt: 'The Great Pyramid of Giza under a blue sky' }
  ],
  wild: [
    { name: 'Maasai Mara', code: 'NBO', img: 'd-safari', tag: 'Sunrise game drives across the plains', ngn: 640000, alt: 'A safari vehicle in tall grass at sunset among acacia trees' },
    { name: 'Iceland', code: 'KEF', img: 'd-iceland', tag: 'Waterfalls you can walk behind', ngn: 1780000, alt: 'Seljalandsfoss waterfall pouring over a green cliff in Iceland' },
    { name: 'Cappadocia', code: 'NAV', img: 'd-cappadocia', tag: 'Float over fairy chimneys at dawn', ngn: 1150000, alt: 'Hot air balloons drifting over the rock formations of Cappadocia' },
    { name: 'Banff', code: 'YYC', img: 'd-banff', tag: 'Lakes the colour of glacier ice', ngn: 2480000, alt: 'Moraine Lake reflecting the peaks of the Canadian Rockies near Banff' }
  ]
};

/* Where travellers actually land when the destination has no airport of its own */
ROAM.ARRIVALS = {
  KIX: 'Fly into Kansai International (KIX), then travel on to Kyoto.',
  YYC: 'Fly into Calgary International (YYC), then travel on to Banff.',
  NBO: 'Flights land in Nairobi (NBO). The onward journey to the Mara is separate.',
  NAP: 'Fly into Naples (NAP), then travel on to the coast.',
  MLE: 'Fly into Velana International, Malé (MLE). Resort transfers are separate.'
};

/* SAMPLE DATA. These carriers, flight numbers and fare rules are placeholders for the
   demo. They are not real airlines, schedules or policies. */
ROAM.CARRIERS = [
  { name: 'Demo carrier A', prefix: 'A' },
  { name: 'Demo carrier B', prefix: 'B' },
  { name: 'Demo carrier C', prefix: 'C' },
  { name: 'Demo carrier D', prefix: 'D' }
];

/* Share of each sample price shown as estimated taxes and fees */
ROAM.TAX_SHARE = 0.22;

/* Price of a child (2-11) and an infant on a lap, relative to an adult */
ROAM.PAX_PRICE = { adults: 1, children: 0.75, infants: 0.1 };

/* Sample fare families. Fees are in NGN per traveller. */
ROAM.FARE_FAMILIES = [
  { name: 'Light', mult: 1,
    bags: { personal: true, cabin: false, checked: 0 },
    change: { allowed: false }, refund: { allowed: false } },
  { name: 'Classic', mult: 1.16,
    bags: { personal: true, cabin: true, checked: 1 },
    change: { allowed: true, feeNgn: 45000 }, refund: { allowed: false } },
  { name: 'Flex', mult: 1.38,
    bags: { personal: true, cabin: true, checked: 2 },
    change: { allowed: true, feeNgn: 0 }, refund: { allowed: true, deductionNgn: 60000 } }
];

/* Indicative exchange rates (NGN per unit) */
ROAM.RATES = { NGN: 1, USD: 1480, GBP: 1960, EUR: 1720 };

/* Nav clock cities */
ROAM.CLOCKS = [
  ['LOS', 'Africa/Lagos'],
  ['LHR', 'Europe/London'],
  ['DXB', 'Asia/Dubai'],
  ['JFK', 'America/New_York'],
  ['CPT', 'Africa/Johannesburg']
];
