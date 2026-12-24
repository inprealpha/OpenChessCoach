# The usage service

It receives a day of use at a time from Players who agreed to share it ([ADR 0029](../../docs/adr/0029-ask-before-telling-anyone-how-the-app-is-used.md)), and shows the owner what the days say. It runs on Cloudflare's free plan, which allows 100,000 requests and 100,000 rows written a day. An install in use sends at most one request every two minutes. Over the limit, requests fail until midnight UTC and nothing is charged.

Until it is set up and its address is in the app, no Player is asked and nothing is sent.

## Setting it up, once

You need a free Cloudflare account. In this folder:

```sh
npx wrangler@4 login
npx wrangler@4 d1 create openchesscoach-usage --binding DB --update-config
npx wrangler@4 d1 execute openchesscoach-usage --remote --file schema.sql
npx wrangler@4 deploy                              # prints the address
npx wrangler@4 secret put READ_PASSWORD            # choose a long one
```

The second command writes the database's id into `wrangler.jsonc`. The address becomes public with the app's code, so its `workers.dev` name shouldn't be a person's.

Try it first with one desktop: `CHESS_COACH_USAGE_URL=https://…workers.dev npm start`. Then put the address into `USAGE_ADDRESS` in `packages/backend/src/usage.ts`, take out the last sentence about sharing in the README's "Your data and phone" ("This version has nowhere to send it yet"), and release.

## Reading it

Open the address in a browser. Any name will do, with the password. `/days.json` has every day as data.

## Deleting

A Player who stops sharing has their days deleted at once. To delete everything: `npx wrangler@4 d1 execute openchesscoach-usage --remote --command "DELETE FROM days"`.
