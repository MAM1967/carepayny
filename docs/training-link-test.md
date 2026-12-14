# Training link test (Phase 2), December 2026

Question: do people who read about pay go on to look at training? This test adds one plain link and counts what happens. It is not proof of demand.

## What changed

- **One link at the end of every home care pay guide page** (`/pay/` and its 6 pages, in English, Spanish, Chinese and Russian: 28 pages). Text: "Looking to become a home health aide? Find approved training programs near you." It goes to the training directory in the same language. No banner, and nothing in the calculator.
- **Hand-checked website links for 3 directory listings** (`src/data/training-program-links.js`). Each goes to the provider's own page about its free, state-approved training. None names a class date or says a class is open. The directory order is unchanged (county, then A to Z). Nobody paid for a link.
- **A new count, `train`:** a tap on the pay guide link. It holds only the page language and which pay guide page it was on. The privacy page lists it.
- **Weekly report:** pay guide views, training-link taps by language and by page, directory views, provider taps by type.

## Why these three listings

| Listing | Link | What the provider's page shows (checked Dec 14, 2026) |
| --- | --- | --- |
| Cooperative Home Care Associates, 400 East Fordham Road, Bronx | https://chcany.org/careers/ | Free HHA and PCA training in the Bronx, English and Spanish. This is CHCA's only Bronx listing. |
| Selfhelp Community Services, 520 8th Avenue, New York | https://selfhelp.net/home-care-training/ | Free HHA and PCA training approved by the Department of Health; names this address. |
| Selfhelp Community Services, 626 Sheepshead Bay Road, Brooklyn | https://selfhelp.net/home-care-training/ | Same page; names this address. |

Notes:
- Selfhelp has a second row at the same Manhattan address ("520 Eighth Avenue", id `selfhelp-community-services-inc-10018`) because the DOH list spells it two ways. It has no link, to stay within 3.
- CHCA trains at other places too (Manhattan, Queens, Staten Island), but its page names boroughs, not addresses, so only the Bronx listing was matched.
- VNSW at Home was a candidate, but its own website could not be opened for checking, so it has no link.

## How it was tested

Preview: https://training-phase2-pay-link.carepayny.pages.dev, phone-size screen (375 x 812), Dec 14, 2026, 20:04 to 20:06 UTC. Preview deploys write to the test dataset `carepayny_events_preview`.

| Language | Pay guide page | Link went to | Stored |
| --- | --- | --- | --- |
| English | `/pay/` | `/training/programs/` | view, `train` (en, /pay/), view |
| Spanish | `/es/pay/overtime/` | `/es/training/programs/` | view, `train` (es), view |
| Chinese | `/zh/pay/` | `/zh/training/programs/` | view, `train` (zh), view |
| Russian | `/ru/pay/24-hour-shifts/` | `/ru/training/programs/` | view, `train` (ru), view |

Then one tap on CHCA's website link on the Russian directory stored `out` (web). The browser sent 14 notes; 14 were stored; none reached the production dataset. The rows are in `tests/fixtures/phase2-trace.json`.

## Review after four weeks (PRD decision rule)

- Fewer than 50 directory views: work on getting more qualified readers before judging demand.
- At least 50 views, and provider taps in at least two different weeks: expand the unpaid link test.
- People reach the directory but rarely tap: check program and link coverage before adding listings.

A phone tap is not a finished call. A map or website tap is not an enrollment. The counts are totals, not one person's path.
