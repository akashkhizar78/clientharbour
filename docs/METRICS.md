# Metric definitions

Every number in ClientHarbour is calculated from lead cards, meetings, payments and setter daily activity. This page explains each one in plain words. The code lives in `backend/app/services/metrics.py` and `projection.py`, and `backend/tests/test_metrics.py` checks every formula against a hand-calculated example.

**Rules that apply everywhere**

- If a calculation would divide by zero, the result is shown as **n/a**, never 0%.
- Filters: **rep** matches leads where that person is the setter or the closer. **Source** matches the lead's source.
- Setters and closers always see only their own numbers, whatever filter they send.
- Dates are stored in UTC.

## Which date puts a record in the range?

| Record | Date used |
|---|---|
| Lead (speed to lead) | Create Date |
| Meeting set / booking lag / DQ rate | Date the meeting was booked |
| Calls scheduled / taken / no-shows / cancels | Date of the meeting |
| Deal won and closed won revenue | Date the lead was moved to Closed Won |
| Closed Lost lead and closed lost reasons | Date the lead was moved to Closed Lost |
| Deposits, cash, refunds | Payment date |
| Dials and conversations | The day they were logged for |

## Setter metrics

| Metric | Formula |
|---|---|
| Dials/DMs sent | Sum of daily dials logged |
| Conversations | Sum of daily conversations logged |
| Booked | Leads that had a meeting booked in the range |
| Conversations to Booked % | Booked ÷ Conversations |
| Speed to Lead | Average minutes from Create Date to First Contacted (leads created in the range that have been contacted) |
| Booking Lag | Average days from Date Booked to Date of Meeting (meetings booked in the range) |
| Meetings set | Meetings booked in the range |
| Calls Scheduled | Meetings whose date falls in the range, any status |
| Calls Taken | Meetings with status Show |
| No-Shows, Cancels | Meetings with that status |
| Declines | Leads where an offer was made and the lead ended Lost (the prospect turned the offer down) |
| Show-Up Rate | Shows ÷ (Shows + No-Shows + Cancels). Rescheduled meetings are left out because a new meeting replaces them. |
| DQ Rate | Meetings set that ended DQ ÷ Meetings set |

## Closer metrics

| Metric | Formula |
|---|---|
| Calls Taken | Show meetings in the range on the closer's leads |
| Offers Made | Leads with Offer Made = Yes that had a Show meeting in the range |
| Offer Rate | Offers Made ÷ Calls Taken |
| Sales | Leads moved to Won in the range |
| Win Rate | Deals won ÷ Calls Taken |
| Win Rate on Offers | Deals won ÷ Offers Made |
| 1-Call vs Follow-Up Sales | Sales split by Sale Type. When a lead is moved to Won without a sale type, it becomes 1-Call if the lead has one Show meeting, otherwise Follow-Up. |
| Closed Won Revenue | Sum of Amount of deals won |
| Average Deal Size | Revenue ÷ Sales |
| Revenue per Call (RPC) | Revenue ÷ Calls Taken |
| Closed Lost Reasons | Count of Closed Lost leads by closed lost reason |
| Follow-Up Aging | Leads in Follow-Up Ongoing with no touch in 7+ days (a live count, not limited to the range) |

## Money metrics

| Metric | Formula |
|---|---|
| Deposits | Count and sum of deposit payments in the range |
| Total Sales | Same as Sales above |
| Revenue Generated | Same as Revenue above |
| Cash Collected | Sum of deposits and payments in the range |
| Deposit to Paid-In-Full % | Of the leads whose first deposit is in the range, the share that are now paid in full |
| Days to Collect | Average days from a lead's first payment to the payment that brought the total up to the deal value (for leads paid in full in the range) |
| Refunds/Clawbacks | Sum of refund payments in the range |
| Net Revenue | Revenue Generated minus Refunds |
| Quota | The team quota for the months in the range, or the rep's own quota when the dashboard is filtered to one rep. Shown only when every month in the range has one. |
| Quota Attainment % | Net Revenue ÷ Quota |
| Commissions per rep | For each lead: (commission base in the range minus refunds in the range) × the rep's commission %. Summed per rep. Can be negative when a clawback lands in a month with no new cash. |

**Commission base** is a setting:
- **Cash collected** (default): reps earn on money that actually came in.
- **Deal value**: reps earn the full deal value in the month the deal is won.

On each lead card, **Earnings** = (lifetime commission base minus lifetime refunds) × commission %. Setters and closers have separate percentages, which default to the rep's own % when the lead is created.

## Home KPIs

Home shows month-to-date numbers for the signed-in rep (their own leads and quota) or, for admins and managers, the whole team. Each KPI is compared with the same days of the previous month (1st to the same date, capped at that month's last day): counts and money as a % change, rates as a change in percentage points. Speed to lead counts as better when it goes down.

| Card | Formula |
|---|---|
| Quota attainment ring | Net revenue this month ÷ quota (rep quota for reps, team quota for managers) |
| On track / Behind pace | Most likely forecast ≥ quota |
| Path to quota | Still needed = quota minus net revenue; per day left; deals needed at the average deal size |
| Pipeline by stage | Count and sum of Amount of open deals in each stage |
| Key deals | The five open deals with the largest Amount |
| Leaderboard (managers) | Closers by closed won revenue, setters by meetings booked, this month |

## Derived lead fields

| Field | How it is derived |
|---|---|
| Date Meeting Booked, Date of Meeting, Meeting Status | From the most recently booked meeting |
| Deposit Amount | Sum of deposit payments |
| Cash Collected | Sum of deposit and payment rows |
| Date Paid In Full | Date of the payment that brought the running total up to the deal value |
| Balance Due | Deal value minus cash collected |
| Last Contacted | Updated automatically when a call, DM, email or note is logged or a meeting is booked. The first one also sets First Contacted. |

## At-risk deals

| Flag | Rule | Default |
|---|---|---|
| Booking lag | The latest meeting is still scheduled and was booked more than N days before it happens | 4 days |
| Follow-up not contacted | The lead is in Follow-Up Ongoing and Last Contacted (or Create Date) is N or more days ago | 7 days |
| Deposit unpaid | The lead has a deposit, is not paid in full, is not Lost, and the first deposit is N or more days old | 14 days |

## Forecast (end of month)

Historical rates come from the last 90 days (setting `projection_history_days`). If there were fewer than 20 resolved calls (shows + no-shows + cancels) in that window, the default rates from Settings are used instead. Each rate is labelled **history** or **default** in the app.

| Input | Source |
|---|---|
| Show rate, offer rate, win rate on offers, average deal size | Same formulas as above, over the history window |
| Follow-up win rate | Follow-up deals won ÷ (follow-up deals won + declines) |
| Upfront cash ratio | Cash collected within 30 days of each sale ÷ deal value |
| Balance collection rate | Deposit to Paid-In-Full % |

```
new sales     = meetings left this month × show × offer × close-on-offer
              + open follow-ups (Proposal, Follow-Up Ongoing, Meeting Follow-Up) × follow-up win rate
revenue       = revenue so far this month + new sales × average deal size
cash          = cash so far this month
              + new sales × average deal size × upfront cash ratio
              + open balances (Won and Deposit leads) × balance collection rate
```

The **Most likely** figure uses the rates as they are. **Best case** and **Commit** multiply the conversion and collection rates by (1 + spread) and (1 - spread), capped at 100%. The names follow the forecast categories used in Salesforce. The spread defaults to 20% (setting `projection_spread_pct`). Deal size is not changed between scenarios.
