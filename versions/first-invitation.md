# Which button can I tap?

Open **Practice** on the second game after choosing to remember a question on the first. The intended first button is **Play as Black**. In a [review of the full build](https://github.com/inprealpha/OpenChessCoach/pull/168#issuecomment-7722766007), the reviewer saw a different question at first. Could that brief change actually lead a player into a different exercise?

I saved **Could the king stay put?** in the Italian Game and opened Practice from the Bishop’s Opening. The generic prompt **Test a reply** leads to a chooser. **Play as Black** takes the player directly to a board. Both actions make sense on their own. Their order matters.

## Compare three implementations

The trial used [946d16f](https://github.com/inprealpha/OpenChessCoach/tree/946d16f7dd7fbcb89d515545c3d28e2d39dbfe08) with the four-game sample. Each row covers 32 openings, eight per condition. These are repeated observations on one machine. They cannot tell us how often players tap the wrong button.

| First view | Openings with a tappable generic button | Openings with a shift lower down | Largest observed shift |
|---|---:|---:|---:|
| Show the game prompt while reading the record | 31 / 32 | 0 / 32 | 0 px |
| Leave out the prompt until the record arrives | 0 / 32 | 30 / 32 | 236 px |
| Reserve its space until the record arrives | 0 / 32 | 0 / 32 | 0 px |

Leaving out the whole block moved the first visible activity down by up to 82 CSS pixels on the phones. Reserving its space costs a short blank area. During the wait a player can still navigate elsewhere. The chosen version uses the existing local read and one flag, with no timer, additional request or cached copy of the record.

On the original build, the interval from inserting the generic action to inserting the saved one varied by browser. The median was **17 ms** across 32 openings. The maximum was **71 ms** in the short WebKit viewport. Time in the DOM can include time when a page is busy. The test also checked the button centre on animation frames, which is more direct evidence that an action was available. These figures come from headless browsers on a shared Linux machine. The time a human would have to react may be even shorter.

I also repeated 32 openings on the [published build](https://github.com/inprealpha/OpenChessCoach/tree/326d444d216d6250693deeba16cf0a1b1b077d36) during the test suite, this time from the exact files packaged for the sample. The wrong button never appeared and the measured control stayed still. Under both CPU throttling and load the longest wait for the right prompt was **601 ms**. The change improves which action appears first. It makes no promise about load time.

**Check the consequence.** In a separate running-app test with two actual saved Reviews, I kept an IndexedDB transaction open using reads. On 25fbefa, tapping the generic action before releasing the local read opened the wrong chooser on desktop and both phones. On 326d444 the same tap could not start an exercise. The correct action arrived on release. The regular chooser was still available when a read was denied. The earlier and later builds left the Review and Coach-call rows unchanged. [During the read](https://github.com/inprealpha/OpenChessCoach/raw/1f5ba71bb9c6dd2fe0e05ec1d2e87e6fb7c07016/h2-loading-390.png) · [After the read](https://github.com/inprealpha/OpenChessCoach/raw/1f5ba71bb9c6dd2fe0e05ec1d2e87e6fb7c07016/h2-settled-393.png) · [Full evidence](https://github.com/inprealpha/OpenChessCoach/pull/170).

**Measurement correction.** The first probe tracked a Lesson link hidden in the mobile layout. That probe could detect a wrong button, but its phone displacement numbers were unreliable. The table and data here use a new run that tracked a visible link. The omission variant moved it in six of eight short WebKit openings. The counts cover sampled animation frames and can miss a change between frames.

## Repeat the comparison

- [Open the demonstration](https://openchesscoach-compare.karmicinjustice.chatgpt.site/c/#/review/1?view=score) or get the [build script](https://openchesscoach-compare.karmicinjustice.chatgpt.site/build-scoresheet.txt) and [sample adapter](https://openchesscoach-compare.karmicinjustice.chatgpt.site/scoresheet-sample.txt). Follow the build script’s instructions. The local copy can be served from its output folder with `python3 -m http.server 8050 --bind 127.0.0.1`.
- To compare against the original, build the sample on 946d16f. Change the revision in the script to match. For the omitted variant use the final [Learn.svelte](https://github.com/inprealpha/OpenChessCoach/blob/326d444d216d6250693deeba16cf0a1b1b077d36/packages/web/src/screens/Learn.svelte), remove the visibility condition and change the first condition in `focus` from `skip` to `!loaded || skip`. The third variant is [326d444](https://github.com/inprealpha/OpenChessCoach/tree/326d444d216d6250693deeba16cf0a1b1b077d36).
- Place [measure-practice.mjs](measure-practice.mjs) next to the app’s root package.json. Use the repository dependencies and installed Playwright Chromium and WebKit. Each process uses a fresh, temporary browser profile and stores one sample question there. No login is needed.

```sh
node measure-practice.mjs http://127.0.0.1:8050/c/ 1280x800
node measure-practice.mjs http://127.0.0.1:8050/c/ 390x844
node measure-practice.mjs http://127.0.0.1:8050/c/ 393x659x3
```

The 390-pixel Chromium viewport repeats with fourfold CPU throttling. The short viewport uses WebKit and a scale factor of three. For each run the script saves the question, opens game two and makes repeated trips to Practice. It checks whether the visible, enabled generic button would receive a pointer event at its centre, and tracks the rounded vertical position of the next Lesson link on desktop and the first visible activity on phones. A shift elsewhere on the page would not necessarily register. The probe is sensitive to scheduling and the order was fixed.

[Original measurements](offer-timing.json) use `current`, `empty` and `held` in table order. The additional `final` rows are the separate run under load. `hits` counts openings with a positive hit test, `shift` counts openings with any measured movement, and `px` is the largest movement. `oneOrMore` counts openings with at least one sampled frame showing the generic action. `peakFrames` is the maximum such frame count for a single opening. The sorted `times` give milliseconds in the DOM for the visible generic prompt, rounded to the nearest millisecond. Zero also covers an absent prompt. `peakDelay` measures the longest click-to-insertion delay for the saved prompt. The runs used for timing include no artificial storage delay.

[Return to the design checkpoints](README.md) · [Try the four games](../TRY.md)
