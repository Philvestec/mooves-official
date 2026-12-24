# Mooves market research

Gathered 24 December 2026 from public pages. Each finding is labelled: **observed** (read on the page), **company claim**, **customer report** (one person's account, not verified) or **conclusion** (ours). This is desk research. No customers, drivers or businesses were interviewed, and that is the biggest gap before launch.

## 1. What goes wrong in this market

| Finding | Kind | Source |
|---|---|---|
| Customers describe prices raised after booking, including £30 to £50 for a 40 to 50 m walk from van to door, £81 for an L-shaped sofa, and £193 more on the day for someone who had booked a whole van | Customer report | [S1], [S2] |
| Removing items gave no refund while adding items cost more | Customer report | [S2] |
| Vans too small for the booking, items refused at the door, missed arrival windows | Customer report | [S1] |
| The same company holds 4.5 out of 5 from 218,067 reviews. Praise is about careful crews who communicate | Observed | [S1] |
| Shiply runs a reverse auction. The customer's deposit is Shiply's fee and the balance goes straight to the transporter | Observed (review site) | [S3] |
| 37 Better Business Bureau complaints in three years, 30 unanswered, nearly half about billing or deposits. Trustpilot is 4.8 from 74,044 reviews | Observed (review site) | [S3] |
| Gophr offers multi-drop, team accounts, API and shop plug-ins, live tracking links and photo proof, from £7.50 by bicycle to £26.50 by large van before VAT, in over 60 UK towns | Company claim | [S4] |
| Taskrabbit now folds its service fee into the hourly rate shown, with a separate Trust and Support fee | Observed | [S5] |
| The total price, with VAT and every mandatory fee, must be shown from the start. Drip pricing is illegal, with fines up to 10% of turnover or £300,000 | Observed (regulator) | [S6] |
| Waste carriers in England move from registration to permits from 22 July 2027, with permit numbers in adverts. Digital waste tracking for carriers is expected from October 2027 | Observed (law firm) | [S7] |
| Digital waste tracking is mandatory in Northern Ireland from January 2027 | Observed (GOV.UK) | [S8] |

**Conclusion.** High ratings and loud complaints sit side by side because the crew is usually good and the price is what breaks. The argument happens at the door, over something the booking form never asked. The opening for Mooves is a price that does not move.

## 2. Comparison

"Not found" means we did not see it on the pages read, not that it is absent.

| | AnyVan | Shiply | Gophr | Taskrabbit | Mooves in this build |
|---|---|---|---|---|---|
| How price is set | Instant price | Transporters bid | Instant price | Hourly rate by tasker | Instant price for seven services, offers for storage, freight and tasks |
| Who holds the money | Not found | Fee to Shiply, balance direct to transporter | Not found | Platform | Mooves holds the full amount until delivery (sandbox) |
| Extra work on the day | Reported as disputed charges | Between the two parties | Not found | More hours | Rate card sets it, and only after the customer says yes |
| Businesses | Not found | Not found | Team, API, multi-drop | Not found | Team, CSV upload, own drivers, API keys, signed webhooks. No multi-drop yet |
| Proof of handover | Not found | Not found | Photo | Not found | Code at both ends, plus photo or description |
| Real customers and coverage | Yes, large | Yes, large | Yes, 60+ towns | Yes | **None yet.** 36 London areas in the preview |

Mooves is behind every one of them on supply, coverage, live maps and trust earned over years. Software alone does not close that.

## 3. What we picked, and why

| Pick | Because | Where to see it |
|---|---|---|
| Ask about floors, lifts, parking and the walk before pricing | These are what people report being charged for later | Where step |
| One total with VAT from the first number shown | It is the law, and it is what customers complain about | Every price |
| Changes on the day go through the rate card and need a yes | Takes the haggle away from the driver and the doorstep | Driver "Extra items", customer approval card |
| Hold the money, take it on delivery | Shiply complaints cluster around deposits | Job page, receipt |
| Start from a sentence | Faster than a form, and still works when only half the facts are given | Home and website |
| Show pay after fees, with load and stairs, before a driver accepts | A driver who knows the job is less likely to refuse it at the door | Driver offer |
| One lifecycle for instant and offer-based work | Customers learn one job page | All services |
| A list of what needs a person | Operations should not have to watch a map | Operations Command |

## 4. UX benchmark

What your six references do well, and what we did with it. Nothing was copied: all artwork, layout and wording are original.

| Reference | Idea worth keeping | Mooves version |
|---|---|---|
| Lavender mobility app | Map first, quick actions, slide to start | The job page opens on the route. Sliding commits a driver, never a tap by accident |
| "Move." yellow and black | Isometric city, vehicle tiles with limits, copyable reference | Our own drawn city, vehicles with weight and space, tap to copy the job number |
| Orange and brown driver app | Offer with a countdown, large next turn | 90 second offer, pay first, one main action per stage |
| "Hello, Noah" white and orange | Mixed-size tiles, floating bar with a centre action | Services sized by how likely you are to need them, black bar with orange plus |
| Orange city, truck load grid | Load shown as space in the van | Load grid worked out from the real items |
| GoDash lime and black | Slide to confirm delivery | Slide, plus the customer's code, so it cannot be confirmed from the kerb |

## 5. How big could it be

We have not put a number on it, because we have no source we trust for one. Work it out from the bottom:

`yearly revenue = households in area × moves or bulky deliveries per household per year × share who pay someone × share we win × average job × commission`

The first two can come from the ONS and the English Housing Survey. The rest have to come from a pilot. Until then any market size on a slide is a guess.

## 6. What to test with real people first

1. Ten people book a real move by typing a sentence. Do they trust the price enough to pay?
2. Ten van drivers read five offers. Would they take them at these rates?
3. Three small shops upload a day of deliveries. What is missing before they would switch?

## Sources (all read 24 December 2026)

- [S1] AnyVan reviews, page 2: https://uk.trustpilot.com/review/anyvan.com?page=2
- [S2] AnyVan reviews, page 9: https://uk.trustpilot.com/review/anyvan.com?page=9
- [S3] moveBuddha, Shiply review: https://www.movebuddha.com/blog/shiply-review/
- [S4] Gophr for business: https://uk.gophr.com/business/
- [S5] Taskrabbit service fee: https://support.taskrabbit.com/hc/en-gb/articles/204411610
- [S6] CMA price transparency summary: https://www.gov.uk/government/publications/price-transparency-cma209/providing-clear-and-accurate-information-about-prices-summary
- [S7] Norton Rose Fulbright, waste reforms: https://www.nortonrosefulbright.com/en/insights/publications/2026/12/waste-reforms-uk-wide-digital-tracking-and-new-permits-for-carr
- [S8] GOV.UK, mandatory digital waste tracking: https://www.gov.uk/government/publications/digital-waste-tracking-service/mandatory-digital-waste-tracking

Mobbin screen research was not possible: it needs a paid plan.
