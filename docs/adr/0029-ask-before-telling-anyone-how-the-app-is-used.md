# The app asks before it tells anyone how it is used

The owner invites people to try the app, a few at a time, and wants to know what works for them and what doesn't. Until now the only way to know was to ask. The questions are few: do people come back, where do they stop, what do they use and skip, and what breaks.

So we decided:

1. **The desktop counts, and sends one row for each day of use.** The row has the numbers of `--counts`, how often each screen was opened, the last screen of the day, requests that failed through a fault, whether an account is linked and a phone paired, the Coach, the app's version and the operating system. There is no stream of events: a day that changes replaces the row before it.
2. **Nothing is sent before the Player says yes.** The question comes in first run and on the main menu until it is answered, with two answers that look alike. Leaving it unanswered shares nothing. The day of the yes is the first one sent.
3. **The Player can read all of it first.** The app shows today's row in words, and the service refuses anything that isn't such a row.
4. **A random number stands in place of a name**, made at the yes. No username, game, position, move or text is sent, and the service keeps no internet address. The owner knows the people they invited, so a day of use may still be recognisable: this isn't called anonymous.
5. **Stopping deletes.** The desktop asks the service to delete every row, and keeps asking until it has.
6. **The service is the owner's own**: a small Cloudflare Worker with a database, in `scripts/usage-service`. While its address in `packages/backend/src/usage.ts` is empty, no Player is asked and nothing is sent.

## Considered options

- **Sharing on by default, with a way to turn it off.** It reaches more people, and with a few testers every one counts. But anyone can run this app, not only those the owner invited, and it promises that games and play stay on the desktop. Rules on privacy in Europe also ask for a yes before a program reads such things from someone's device.
- **PostHog or another analytics service.** Free for this many events, with charts ready made. It is another company that sees the Player, and it is built around streams of events, which hold much more than the questions need.
- **Supabase.** Its free projects pause after a week without use, which a handful of testers will reach.
- **A Google Sheet with a script.** Free, and the rows are easy to read. Its script can't be tested here with the app, and a sheet is easy to share by mistake.
- **Only the file a tester sends by hand** (`--counts`). Nothing to run, but it says nothing about people who give up, and they are the ones to learn from. It stays for those who prefer it.

## Consequences

- People who say no, or leave before answering, are missing. The owner knows whom they invited, and can ask them.
- With a few testers the numbers point to what to ask about. They don't measure whether players get better, and don't compare two ways of teaching.
- A tester with two desktops counts twice.
- A new count is added in `packages/shared/src/usage.ts`, and the service has to be deployed before the app that sends it is released.
