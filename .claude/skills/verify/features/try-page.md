# The page that needs no install

One web page, made of static files: a Lichess username brings up one of the Player's own mistakes to
play again. It has no desktop, no pairing, no Coach and no memory. **Nothing publishes it**: whether and
where to host it is the owner's decision.

## Sub-features

- **Where do you play?** Lichess takes a username, `@name` or the address of a Lichess page. chess.com games
  aren't looked up by name yet, so there the Player pastes one game and says which side was theirs.
- **Finding a mistake** (`packages/web/src/try/finder.svelte.ts`). The newest 30 games arrive one by one and are
  looked through as they come, lost ones first, with the desktop's steps (`packages/shared/src/look-through.ts`)
  and depth, by the one-thread Engine. The first confirmed mistake goes on the board. While the Player thinks, the
  Engine finds the next and then rests.
- **The position** is a second chance as the app has it (`components/ChanceBoard.svelte`): the move, the opponent's
  best answer, the verdict with its reasons (`second-chances.md`). The next one comes from another game until
  every game had its turn. The first answer ends with one line about the full app.
- **What goes wrong is said plainly**: no such player, no finished games, Lichess's limit, Lichess out of reach, a
  game without a result, games without a mistake. The cursor goes back to the name.
- **Nothing leaves the browser** but the one request to Lichess. The page's content policy allows no other, and a
  reload forgets everything.

## Drive

```bash
npm run build:try -w @chess-coach/web      # packages/web/dist-try
npx vite preview --config vite.try.config.ts   # in packages/web
```

`try-page.spec.ts` covers the path at 1280, 390 and 320 px from a plain host in a folder, with a stand-in for
Lichess. The real Lichess answers 404 to automated browsers (their own list of crawlers), so only a person's
browser shows the whole path against it.
