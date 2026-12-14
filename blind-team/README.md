# Blind design review

> **Release note.** This judgment concerns earlier captures. Only the rubric, observations and scores remain. The run labels identify variants. They do not name people.


This is one model's visual judgment of captured app states. It does not measure learning, preference, accessibility, task completion, or performance with real people. Labels X, Y and Z are randomized. I evaluated rendered captures without consulting implementation or past design assessments.

## Protocol fixed before viewing captures

This chapter preserves the rubric, scores and review. The paths in the evidence trail identify the captures used during evaluation. The captures are omitted, so readers cannot independently rescore those views from this chapter.

Target use is frequent game review, focused practice, and asking why a move matters. The audience includes interested amateurs who want a serious chess tool. The primary constraint is an ordinary mobile Safari content area of 393 × 659, with a second check at 1280 × 800 on desktop. Also check any available shorter, narrower, or expanded states. Judge visible affordances and content only. Flag unobserved behavior as uncertain.

| Dimension | Weight | Strong evidence |
| --- | ---: | --- |
| Read the position and explanation together | 30 | The board, relevant position or moves, and useful text remain comprehensible together, especially with details expanded on the phone. |
| Decide what to do | 25 | A first-time player can identify a productive action and an experienced player can find review, practice and a way to ask why. The current state and next action are unambiguous. |
| Visual craft and chess identity | 20 | Legible type, specific language, well-proportioned board and controls, alignment, tonal balance and a coherent professional character invite sustained use. |
| Density and behavior across screens | 15 | The interface uses the visible area intentionally. Important information survives constrained heights and larger displays without excess empty space or control collisions. |
| Continuity across tasks | 10 | Orientation, navigation, interaction cues and styling transfer from entry to review to explanation and any visible practice state. |

Score each dimension from 1 to 5 in half steps, then multiply by the weight divided by 5. A 5 is a convincing solution across available scenarios, 4 has contained weaknesses, 3 has recurring friction or a key trade-off, 2 has a major visible problem, and 1 is unusable for the goal. These weights express priorities, and the small numerical differences should be treated as judgment calls. For close calls, prioritize the expanded phone explanation, then immediate entry clarity.

### Scenarios

1. Arrive on mobile. Locate where to start or resume a review, practice a position, or ask a question. Look for competing choices and cues for amateurs.
2. At a decision point, read the board and last or candidate move. Decide what to do or ask next. Check which supporting context survives the fold.
3. Expand the explanation. Try to relate its claims to the position, then find how to continue. Check any smaller supplied screen for the same constraints.
4. Repeat on desktop. Look for continuity of emphasis, text measure, scaling, persistent context, and any additional controls.
5. Compare secondary screens if available, checking whether the visual system and task cues hold up beyond a hero view.

## Blind verdict

**Y narrowly wins for a coaching app. X has the cleanest small-screen explanation. Z has the strongest standalone exercise.** I would develop Y as the overall product, take two labeled phone actions and the branch alignment from X, and make Z's playable example a practice destination. All three solve the physical constraint of showing the whole position and both core explanations at 393 × 659. The difference is how clearly each leads a player to the reason for a move.

| Rank | Design | Position + text | Decisions | Craft | Density | Continuity | Weighted total |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Y | 4.5 | 4.5 | 4.5 | 4 | 3.5 | 86.5 |
| 2 | X | 4.5 | 4 | 4 | 4.5 | 4 | 84.5 |
| 3 | Z | 4.5 | 3 | 4 | 4.5 | 3.5 | 78.5 |

The first two are close. Y gains most from explaining an actual threat immediately, placing a specific follow-up next to it, and giving the desktop board, history and coach distinct areas. X is my choice if the brief gives overriding priority to consistent navigation and the clearest expanded phone view. Z is the choice for a dedicated interactive chess workbook. The brief here gives equal legitimacy to opening one's own game and starting an exercise.

## What the captures show

I read the 1179 × 1977 captures at their logical size of 393 × 659. The other supplied phone images are 390 × 844. I used the latter as separate examples, without assuming that all their content or layout would persist at the shorter height. Desktop originals are 1280 × 800. Approximate board widths below are from visible square boundaries, excluding exterior coordinates.

| 393 × 659 state | X | Y | Z |
| --- | --- | --- | --- |
| Home | Clear next lesson, recent result, review and practice choices. No board preview. | Recognizable lesson position, distinct start action, three destinations, recent game. | Playable-looking example with a real question, immediate hint and solution. Personal review is behind the menu. |
| Key moment | ~354 px board, three moves per side, two evaluations and two clear actions. | ~352 px board, player metadata, a compact move line, two prominent choices, an explanation in ordinary language and dedicated navigation. | Same geometry as X. The green recommendation arrow differs from the blue evaluation and action. |
| Explanation open | ~306 px board, both labeled move explanations and both actions fit cleanly. | ~296 px board, side and move state, explanations, a specific why question and both actions. The next heading peeks under the footer. | Same successful fit as X, with more pronounced blue controls. |
| Trying a line | Move-number columns align the game, trial, predicted reply and active move. Specific continuation at the bottom. | Current move clear, but the beginning of the trial line is abbreviated at a critical point. | Same useful branching diagram as X. |

### Y

- **Hierarchy and beauty.** The lesson preview, restrained color, carved pieces and confident move typography form the most distinctive complete visual system. The large played/best pair gives the eye a destination immediately after the board. On desktop the vertical score sheet and evaluation trace share a time axis. This preserves a large central board and lets the right column begin with the coach. The narrow graph is good for locating a swing, less useful for reading its size.
- **Decision cost.** In the supplied review entry, the actual position and why the knight matters are already visible. “Why axb4 first?” introduces a concrete comparison between the pawn, rook and king blocking the f-file. This is the clearest demonstration of the app's teaching value. The first short-phone view spends the corresponding action space on a question-bubble icon and “Retry.” An amateur has to infer whether the bubble means help or a question about this move, and whether Retry starts a fresh attempt or plays the recommendation.
- **Continuity.** The active review changes from a game title to a move header with Done, then to a separate comparison screen. On desktop, "Next moment" is primary where mobile emphasizes retry. Secondary screens alternate between a lean text layout and more prominent rounded cards, particularly Lessons. Desktop Plan separates the example line from its prompt by a large blank region. The piece-as-menu-icon idea is visually coherent but a knight means Learn on one screen and Puzzles on another.
- **Most valuable fixes.** Label the bottom action “Ask why” and use a specific action matched to its actual behavior, such as “Try again” for an unaided attempt or “Try axb4” for a guided line. Put these around a tighter moment switcher. Keep “Why axb4 first?” as the contextual follow-up. At short heights collapse “Compare moves” into a complete disclosure row or place it wholly below the visible section. The clipped fragment above the footer looks accidental. Preserve the move immediately after the fork, then elide middle moves before the current move. In the supplied branch the original Rxf7 is visible and the critical alternative Kxf7 is omitted. In the comparison, distinguish the move that makes the lines different from the move currently on the board. Rxf7 appears highlighted while the board says “After 13. Qxf3.” Use an underline for the difference and a separate current-position marker. Keep the same interaction color for the same role across screens.

### X

- **Hierarchy and beauty.** The green, warm paper, high-contrast silhouettes and readable outside coordinates are especially easy to scan. The trial diagram gives the strongest spatial account of a variation. The home screen has clear destinations, a specific latest result and a clear route back. The recent-game board on desktop gives the design character, while phone home is largely a text menu. In mobile practice, step progress and move choices read clearly.
- **Decision cost.** The public review opens on the starting position, a list of graded moments, practice links and an unavailable question field. The player must identify a row before the board explains anything. At the selected moment, the short phone loses the explicit mistake summary and before-move caption available elsewhere. The one-line instruction “Take the bishop. If ...exf3, play Qxf3.” gives the answer away while omitting the threat. Expanded, the cause and alternative are genuinely clear. The main desktop view repeats context in a grid, a graph and a comparison, then repeats the selected move and numbers again in Coach's notes.
- **Most valuable fixes.** Open the last studied or first important position with the list available from the moment counter. Combine “Before 11. Bxf7+” and “White to play” into the compact top row or a caption in the unused gap under the second explanation. Keep the repeated action pair. Use a short causal teaser such as “Your knight is attacked. Take the bishop first.” Reduce the short-phone move table to one line when necessary to recover a second line of explanation. In desktop notes, replace the recap with one account of the consequence and one question about the opponent's reply. Reuse the lesson page's plain wording and trim repeated titles on lesson buttons.

### Z

- **Hierarchy and beauty.** The blue book is an unusually strong invitation to think. The aligned Plan and Your line rows, visible missing move, board and direct questions make changing sides and testing an alternative coherent. The expanded book note keeps a roughly 290 px board beside the task in the same phone viewport. The white field, crisp board and vivid blue feel serious. Numerous blue rules, action links and very heavy headings can compete for attention.
- **Decision cost.** Desktop offers examples, a personal game and lessons at once. Phone home gives no visible clue to personal review beyond the menu. “Play Black” starts with Black at the top. This orientation can make sense for comparing both sides, but a first-time player gets little indication of why. The compact view also omits the instruction that the board will play White's castle automatically. At 390 × 844, sizeable gaps appear above and below the position while the key question remains near the bottom.
- **Most valuable fixes.** Offer a labeled “My games” shortcut alongside the example counter and surface the task before the move table. Use the tall phone's excess space for one instruction about the automatic reply. Surface Flip adjacent to the side cue. Keep the board stable while comparing two sides. Match the recommended move arrow to the blue evaluation bar or add a common destination marker. Use neutral dividers internally and keep strong blue for interactive and selected elements. In review, apply X's improvements as well.

## Checks for the next iteration

1. At 393 × 659, the full board, whose turn, before or after which move, the tactical cause and consequence, and the two main actions should fit without any clipped line. Reserve a full action row. Reclaim repeated metadata before reducing body size. At shorter heights make secondary comparisons scroll separately if needed and keep the position and actions in view. Check a long translated or enlarged explanation with browser controls present.
2. Test the first entry and one move after branching. Ask a player to identify the threat, the move that differs, the position currently displayed and where they can ask a follow-up. The images show why these are worth testing. They do not establish how players would respond.
3. Check that labels keep the same meaning from review through practice. Verify the keyboard-open state, focus handling, text enlargement, contrast and actual hit areas on a device. These capabilities cannot be established from static captures.

## Evidence trail

The principal comparisons use each design's `retina/{home,moment,details,branch,return}-393x659.png`, `public/{home,review}-{phone,desktop}.png`, `extra/{moment,branch}-{phone,desktop}.png`, and `extra/details-phone.png`. Additional evidence includes X and Z's reply and desktop details, Y's prevent, timing, caught and changed states, Z's index, book note, setup play, proof, other, repair, compare, comparison and take states, plus the supplied first, games, learn, lessons, lesson, study, puzzles, board, second look, play, plan, move order, clue, profile, pairing, settings and offline views. Different variants show different points in a line. Absence of a state from the evidence is not proof of a missing feature.

## Key revealed after scoring

The protocol was saved before the first image was viewed, at about 14:45 UTC on 14 December 2026. A randomized assignment hid run IDs during evaluation. Visual identity and the nature of distinctive extra states were evident from the screenshots themselves. The ID mapping was printed only after the written assessment and scores were saved.

| Label | Run ID |
| --- | --- |
| X | green3 |
| Y | ivory5 |
| Z | book2 |
