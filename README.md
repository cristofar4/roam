# ROAM

A flight booking landing page built around the feeling of a window seat: the
hero is the view from seat 14A, the search box is a boarding pass, and
destinations, fares and menus are shown on split-flap departure boards.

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
| **Hero** | The window shade lifts on load to show an aerial view. Every 7 seconds clouds sweep across the glass and a new destination appears, while the split-flap headline flips to its name and the cabin glow changes colour. Tap the window for the next view. **Surprise me** picks a destination for you. |
| **Search** | A boarding-pass form with round trip, one way and multi-city options. It has airport autocomplete (keyboard friendly), swap, native date pickers, traveller counters and cabin class. The stub mirrors your route and date. |
| **Flexible dates** | A seven-day fare calendar that marks the lowest day and tells you how much you'd save. Tap a day to move your trip. |
| **Destinations** | Four tabbed collections in a bento grid. Each card has a postage-stamp price and a postmark, and **Find flights** loads that city into the search. |
| **Departures board** | A live-feeling split-flap board of deals leaving Lagos that rolls every few seconds. Tap a row to load it. |
| **Results** | Flight options built from real airport coordinates and time zones. You can sort by recommended, cheapest, fastest or fewest stops (cards animate into place) and open fare tiers (Light, Classic, Flex). |
| **My trips** | A phone mock-up with a live trip card, check-in progress and a gate-change alert. |
| **Send-off** | A newsletter sign-up with validation and a closing headline. |

The currency switcher (NGN, USD, GBP, EUR) converts every price on the page using
indicative rates in `assets/js/data.js`. All fares are illustrative samples.

## Files

```
index.html             markup
assets/css/styles.css  design tokens, components, responsive rules
assets/js/data.js      airports, destinations, sample fares, rates
assets/js/splitflap.js split-flap display component
assets/js/main.js      all interactions
assets/img/            photography (WebP)
```

## Notes

- Works from 360px phones up to wide desktops with no horizontal scrolling.
- Respects `prefers-reduced-motion`: flips and transitions become instant.
- Search, fare selection, price tracking and sign-up are front-end only. Nothing
  is sent anywhere, and the fare picker ends before checkout.

## Photo credits

All photographs come from [Unsplash](https://unsplash.com) and are used under the
[Unsplash License](https://unsplash.com/license). Source images:

| File | Unsplash photo |
| --- | --- |
| win-capetown | photo-1580060839134-75a5edca2e99 |
| win-dubai | photo-1518684079-3c830dcef090 |
| win-maldives | photo-1514282401047-d79a71a590e8 |
| win-santorini | photo-1613395877344-13d4a8e0d49e |
| win-dubrovnik | photo-1555990793-da11153b2473 |
| win-london | photo-1513635269975-59663e0ac1ad |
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
