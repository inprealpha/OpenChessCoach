# Third-party notices

OpenChessCoach is licensed under the GNU General Public License, version 3 or later (`LICENSE`).
This page lists only what we ship or publish whose licence asks to be named.

| What | From | Licence |
| --- | --- | --- |
| Stockfish 18, the Engine | [official-stockfish/Stockfish](https://github.com/official-stockfish/Stockfish), WebAssembly build by [nmrugg/stockfish.js](https://github.com/nmrugg/stockfish.js) (source code at both) | GPL-3.0; MIT for the Node loader, `dist/stockfish/index.cjs` |
| chessops, the chess rules | [niklasf/chessops](https://github.com/niklasf/chessops) | GPL-3.0-or-later |
| Svelte, in the web app | [sveltejs/svelte](https://github.com/sveltejs/svelte) | MIT |
| Codex SDK, in `dist/start.js` | [openai/codex](https://github.com/openai/codex/tree/main/sdk/typescript), Copyright 2025 OpenAI | Apache-2.0 (`dist/codex-sdk-LICENSE.txt`) |
| Maia-3 (5M), downloaded after install: converted to ONNX by `data-prep/maia3-onnx-export.py`, and rounded to 8 bits for paired devices | [CSSLab/maia3](https://github.com/CSSLab/maia3), University of Toronto; [weights](https://huggingface.co/UofTCSSLab/Maia3-5M), revision `b6559de2398d7140b985f28fd2c19fb5e47ddabe` | AGPL-3.0. The weights name no licence of their own, so we treat them like the code. OpenChessCoach's source is at <https://github.com/inprealpha/OpenChessCoach> |
| The cburnett pieces, in the app's icon and on the welcome page | Colin M.L. Burnett, by way of [Lichess](https://github.com/lichess-org/lila) | GPL-2.0-or-later |
| Inter, the typeface | [rsms/inter](https://github.com/rsms/inter), © 2016 The Inter Project Authors | [OFL-1.1](packages/web/public/fonts/inter-LICENSE.txt) |
| IBM Plex Mono, the typeface | [IBM/plex](https://github.com/IBM/plex), © 2017 IBM Corp. | [OFL-1.1](packages/web/public/fonts/plex-mono-LICENSE.txt) |
| Some Lesson positions (`data/lessons/`, `data/lesson-sources/`) and the texts in `data/open-texts.json`, adapted | Wikibooks and Wikipedia contributors; each names its page, and the app shows it beside the position | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
