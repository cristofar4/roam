# ROAM

A flight booking landing page built around the thrill of departure: the hero is
real footage of a jet rolling down the runway, lifting off and climbing into the
clouds, the search box is a boarding pass, and destinations, fares and menus are
shown on split-flap departure boards.

Plain HTML, CSS and JavaScript. There's no build step and no dependencies.

## Run it

Open `index.html` in a browser, or serve the folder so it behaves like a real site:

```bash
python3 -m http.server 8000
```

Then visit http://localhost:8000.

## What's on the page

| Section | What it does |
| --- | --- |
| **Navbar** | A floating boarding pass with perforated notches between its stubs. A small jet flies between links on hover, drawing a dashed contrail, and follows the section you're reading. It also has a split-flap world clock (LOS, LHR, DXB, JFK, CPT), a currency switcher and a route-line scroll progress bar. On phones the menu opens as a departures board. |
| **Hero** | Real video of a Boeing 777 taking off at dusk: it emerges from mist on the runway, rotates, lifts off and climbs away until the cloud swallows it, then the loop starts again. On desktop the footage fills the hero; on phones and tablets it becomes an edge-to-edge film strip under the buttons so the whole plane stays in view. A flight card shows the destination, and its altitude and speed follow the footage ("Taking off for", then "Climbing to"). The split-flap headline flips to a new city every few seconds. **Surprise me** picks one and loads it into the search, and the card has pause and next buttons. |
| **Search** | A boarding-pass form for round trip, one way and multi-city (up to 5 flights, each with its own airports and date). It has airport autocomplete (keyboard friendly), swap, native date pickers, traveller counters and cabin class. It checks for identical departure and arrival airports, past dates, returns before departure and multi-city flights out of date order, and explains what to fix. |
| **Flexible dates** | A seven-day fare calendar that marks the lowest day and tells you how much you'd save. With "Flexible dates ±3 days" ticked in the search panel it shows three days either side of your departure; unticked, it starts on your departure date. Tap a day to move your trip. |
| **Destinations** | Four tabbed collections in a bento grid. Each card has a postage-stamp price and a postmark, and **Find flights** loads that city into the search. |
| **Departures board** | A live-feeling split-flap board of deals leaving Lagos that rolls every few seconds. Tap a row to load it. |
| **Results** | Sample itineraries built from airport coordinates and time zones. Each card shows every flight in the trip (outbound and return, or each multi-city flight) and the total for all travellers. "Details & fares" lists each segment with carrier, flight number, airports, local dates and times, next-day arrivals and layovers, then compares the Light, Classic and Flex fare families (baggage, change fee, fare difference, refund deduction) and breaks the price down per traveller with estimated taxes. If a search can't be shown, the results explain why instead of showing another route. |
| **My trips** | A phone mock-up with a live trip card, check-in progress and a gate-change alert. |
| **Send-off** | A newsletter sign-up with validation and a closing headline. |

### Sign in and create account

`login.html` and `signup.html` share one layout: the same take-off footage in a rounded
card on the left, the form on the right, a slim header and footer.

- **The video card is a window seat cut like a boarding pass.** On arrival a cabin
  window shade covers it, gets a little tug and flies up to reveal the takeoff.
  Pausing the video pulls the shade halfway down; clicking the shade lifts it again.
  Ticket notches and a perforated tear line (like the navbar) separate the stub.
  A small plane rides the tear line exactly as far through the clip as the real
  plane, lighting it orange behind it and tipping its nose up at lift-off. A status
  chip flips through ROLLING, LIFT-OFF, CLIMBING and IN CLOUD on split-flap tiles,
  with a clip timer. On desktop the card tilts toward the pointer, its layers drift
  at different depths and a glass glare follows the cursor. When you sign in or
  create the account, a contrail crosses the window, the glass flashes, the board
  reads CLEARED and the headline greets you by name.
- **Member pass:** a boarding pass on the video card fills in as you type. Your name
  flips onto split-flap tiles, the seat is picked from your name and the barcode is
  drawn from your email. When you sign in or create the account it straightens and
  gets a green "Cleared" stamp.
- **Continuous footage:** moving between the two pages keeps the video at the same
  moment and slides only the form (cross-document view transitions, where supported).
- **Continue with Google:** the G sits in a small round window ringed by a turbine fan
  in Google's four colours. The fan spins up on hover and faster on press, and a
  colour ring runs around the button. The G itself is never moved or changed. It then
  says plainly that Google sign-in isn't connected yet.
- **Create account / Sign in:** the button is a ticket with a tear-off stub holding the
  arrow. On hover the stub starts to tear and its perforation runs. On submit the stub
  rips off and flies away while a plane rolls down a runway inside the button and
  takes off. On success the stub comes back as a green check; after an error it snaps
  back on. "Search flights" after signing in uses the same ticket.
- **Header button and Sign out:** the letters flip over one by one like a departures
  board on hover, and the header button fills with navy from the left.
- **Remember me:** the box lights up like the seatbelt sign when ticked.
- **Password:** a GATE to CRUISE meter where the plane climbs as the password gets
  stronger, a live checklist, a check against common passwords and your own name or
  email, show/hide with a blink, and a Caps Lock warning.
- **Email:** format checks and a "Did you mean …@gmail.com?" suggestion for typos.
- **Sign in:** clear messages for an unknown email or a wrong password, a 30-second
  pause after 5 wrong tries, and Remember me (stay signed in on this browser rather
  than only until the tab closes).
- **Home page:** once signed in, the navbar button shows your first name and opens a
  small account sheet with Sign out.

The currency switcher (NGN, USD, GBP, EUR) converts every price on the page using
indicative rates in `assets/js/data.js`. All fares are illustrative samples.

## Files

```
index.html             markup
assets/css/styles.css  design tokens, components, responsive rules
assets/js/data.js      airports, destinations, sample fares, rates
assets/js/splitflap.js split-flap display component
assets/js/main.js      all interactions
login.html, signup.html sign in and create account
assets/css/auth.css    styles for the two account pages
assets/js/auth.js      demo accounts, validation and animations for them
assets/img/            photography (WebP)
assets/video/          hero video loops (WebM + MP4) and poster frames
```

## Notes

- Works from 360px phones up to wide desktops with no horizontal scrolling.
- Respects `prefers-reduced-motion`: flips and transitions become instant and the
  hero video starts paused on a still of the climb. Data-saver connections get the
  still only, until the viewer presses play.
- The hero video comes in two sizes (1600px and 720p) in WebM (VP9) with MP4 (H.264)
  as the fallback, picked by screen size and browser support. It pauses itself
  when scrolled out of view.
- Search, fare selection, accounts and the newsletter are front-end only. Nothing is
  sent anywhere, and the fare picker ends before checkout.

## Sample data and demo features

Everything below is clearly labelled on the page:

- **Flights and fares:** carriers ("Carrier A" to "D", each tagged "Sample"), flight numbers,
  schedules, prices and fare-family rules are generated sample data in
  `assets/js/data.js` and `assets/js/main.js`. They are not real airlines, live
  availability or airline policies.
- **Departures board:** times and statuses are simulated ("Demo flight status").
- **Hero flight card:** altitude and speed are illustrative.
- **Accounts are demo accounts.** There is no ROAM server, so an account is saved
  only in the browser where it was made (`localStorage`). The password itself is never
  stored: only a salted PBKDF2-SHA-256 hash (120,000 rounds). Accounts can't be
  recovered on another device or after clearing site data, and "Forgot password?"
  explains this and offers to remove the account instead. Hashing needs the https
  version of the site (or localhost). Real accounts need a backend; Google sign-in
  also needs a Google OAuth client set up for the site's domain.
- **Not built yet:** My trips (gate alerts, offline boarding passes, saved
  travellers, sharing), booking management, price alerts and the newsletter. Their
  buttons open a sheet that says so, and the account pages list those features as
  "Planned for ROAM accounts".
- **Help, support and policy links** open sheets describing what the demo actually
  does. No terms of use or privacy policy for a live service have been published.

## Video credit

The hero video is adapted from
[“Plane Spotting China Eastern airlines cargo CK-262 B777-200ER Takeoff”](https://commons.wikimedia.org/wiki/File:Plane_Spotting_China_Eastern_airlines_cargo_CK-262_B777-200ER_Takeoff.webm)
by small Jia ([original on YouTube](https://www.youtube.com/watch?v=38LAOlWpTMo)),
via Wikimedia Commons, licensed
[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Changes: trimmed to the
take-off and climb, part of the climb sped up, colour graded, a cloud dissolve
added at both ends so it loops, audio removed and re-encoded at two sizes. The
credit also appears in the site footer.

To use different footage, replace the files in `assets/video/` keeping the same
names (`hero-1600` and `hero-720`, each as `.webm` and `.mp4`, plus
`hero-poster.webp` for the first frame and `hero-still.webp` for viewers who
start paused).

## Photo credits

All photographs come from [Unsplash](https://unsplash.com) and are used under the
[Unsplash License](https://unsplash.com/license). Source images:

| File | Unsplash photo |
| --- | --- |
| win-capetown (flight card) | photo-1580060839134-75a5edca2e99 |
| win-dubai (flight card) | photo-1518684079-3c830dcef090 |
| win-maldives (flight card) | photo-1514282401047-d79a71a590e8 |
| win-santorini (flight card) | photo-1613395877344-13d4a8e0d49e |
| win-dubrovnik (flight card) | photo-1555990793-da11153b2473 |
| win-london (flight card, My trips) | photo-1513635269975-59663e0ac1ad |
| d-lisbon | photo-1585208798174-6cedd86e019a |
| d-kyoto | photo-1493976040374-85c8e12f0c0e |
| d-paris | photo-1502602898657-3e91760cbb34 |
| d-newyork | photo-1534430480872-3498386e7856 |
| d-capetown | photo-1576485290814-1c72aa4bbb8e |
| d-santorini | photo-1570077188670-e3a8d69ac5ff |
| d-amalfi | photo-1612698093158-e07ac200d44e |
| d-maldives | photo-1573843981267-be1999ff37cd |
| d-dubai | photo-1512453979798-5ea266f8880c |
| d-marrakech | photo-1597212618440-806262de4f6b |
| d-istanbul | photo-1524231757912-21f4fe3a7200 |
| d-cairo | photo-1503177119275-0aa32b3a9368 |
| d-safari | photo-1516426122078-c23e76319801 |
| d-iceland | photo-1476610182048-b716b8518aae |
| d-cappadocia | photo-1641128324972-af3212f0f6bd |
| d-banff | photo-1503614472-8c93d56e92ce |
| promo-departures | photo-1517400508447-f8dd518b86db |
| news-contrail | photo-1525624286412-4099c83c1bc8 |

Each image is available at `https://images.unsplash.com/<photo id>`.
