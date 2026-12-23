# The rating answers "am I getting better?", beside what luck does to a rating

The Player Profile answered "am I getting better?" from mistakes: 20 games against the 20 before, and "fewer" or "more" only when chance didn't explain it (ADR 0016). That is honest and almost never says anything. It notices a player who has really cut their mistakes by a fifth one time in five. A linked account already carries a better measure, the rating, which players look at anyway and read wrongly: a week of ups and downs looks like progress or collapse.

We measured what a rating can say before building a screen for it (`docs/research/rating-progress.md`): 18 million Lichess games of 2015, and the last one to two years of 93 Lichess and 58 chess.com players of today.

- **Luck moves a rating a long way.** A player whose strength never changes drifts up to 70 points either way over a few hundred games, one time in ten more. Most of what a rating does in a month is luck. Of a clear change over a year, about a third is.
- **Nothing cleverer reads it better.** Averages, fading weights and the results themselves followed later results no better than the site's own number.
- **It still beats counting mistakes.** With 200 games it finds a real gain of 100 points about half the time, 150 points four times in five, 200 nearly always.
- **A bad spell is normal.** Somewhere in any 100 games, half of all players fall 60 points or more from their best, and one in ten falls 100. Players in such a dip who hadn't clearly changed over the year were a little higher 100 games later, not lower.

So we decided:

1. **The Player Profile shows the rating over a year,** with the site's own number, a line, and in grey how far luck alone would have moved it. There is one sentence of verdict: getting better, slipped, no clear change, or too early to say.
2. **A change counts only once it is past what luck does nine times in ten,** and then "probably". It is said flatly from one and a half times that. After a "probably" about one in six is back past its start 100 games later, after a flat one about one in twelve.
3. **Players who slipped read that a third or more usually comes back,** because it does on both sites. Those who rose read no forecast: on Lichess they give about a third back, on chess.com nothing.
4. **A dip is set beside everyone's dips.** A Player 40 or so points below a recent best reads how far, since when, and how far half of all players fall. A fall is never called a slip because of a bad week.
5. **One home for the question.** "Am I getting better?" leaves the Play questions, and "Your mistakes" keeps how often without saying which way.
6. **No past year, no question.** The desktop fetches the linked account's games of the past year when the Player first looks at their rating, once, behind any game the Player is waiting for.
7. **The rating the app goes by follows the games.** Maia-3, the next Lesson and the opponent's strength used the rating read when the account was linked, however long ago. New games carry it, so the desktop reads it from them and asks the site nothing.

## Considered options

- **A chart alone.** The site has one. What it lacks is what luck does.
- **A forecast, or a "true strength" number.** Players would compare it with their rating and trust neither. It was no better at following later results.
- **Best rating as the headline.** It only ever goes up, so it always flatters.
- **Joining time controls or sites into one number.** Their scales differ. Each has its own story, the one played most lately first and the others a tap away.
- **A shorter stretch when a Player asks about this month.** Nearly all of a month is luck, and the screen would mostly say so.

## Consequences

- A Player with no linked account, or fewer than 50 rated games at one time control in a year, gets no answer. Results against rated opponents inside the app could give one; that isn't built.
- On chess.com "getting better" comes up on 45% of days, against 21% on Lichess. That is mostly newer accounts still climbing: those over a year and a half old hardly rose. Whether they learned or were first rated too low, their rating can't say.
- 151 players is a small sample for how often a call is reversed. A called slip is the less certain one: on chess.com nearly one flat "slipped" in five was undone within 100 games.
- It says nothing about why. A rising rating doesn't show that the app helped.
