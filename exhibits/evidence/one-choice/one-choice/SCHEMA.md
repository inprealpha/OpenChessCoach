# One decision

`coach.decide(request)` and `coach.baseline(request)` are deterministic functions of one JSON object. No network or I/O. Each returns one JSON-compatible object. Judges can compare the same response fields for both.

## Request

| Field | Type and meaning |
|---|---|
| day | Required integer local study day. Same origin as all other dates. |
| cards | Required array of available candidates, possibly empty. Order carries no information. |
| seconds | Optional integer 0–90 for the whole opening, including feedback. Default 90. |
| mode | Optional `auto` (default), `try` (wants a turn), `show` (no question), or `stop` (leave). |
| goal | Optional object with one or more of `id`, `game`, `topic`, all nonempty strings. Today's exact request. Combined fields must all match. An ID explicitly asks to revisit that card if necessary. |
| memory | Optional object described below. |

Each card requires all fields below. Strings are nonempty opaque identifiers. Every input candidate is from a **completed** game or a vetted exercise. Never pass a live game.

| Field | Type and meaning |
|---|---|
| id | String unique within the candidate set. |
| board | String identifying this position and all near duplicates. Same key means it is a repeat, even across games or card IDs. Different keys are independent opportunities. |
| game | String for a personal game, or JSON null for a vetted exercise. |
| day | Integer, no later than the request day. One date per game. Ignored for exercises. |
| topic | String identifying one teachable decision. |
| ready | Boolean. True certifies a safe, clear, verified teaching line including feedback and alternatives. False is unusable. |
| tier | 2 for a consequential natural decision, 1 for a smaller teachable one. |
| show_s | Positive integer total seconds needed to show and explain. |
| try_s | Positive integer total seconds needed for a turn and feedback. At least show_s. |

All memory fields are optional. Omission means unknown or empty.

| Field | Type and meaning |
|---|---|
| avoid | Array of topic strings the player does not want suggested. Today's explicit matching topic or card request permits a one-time exception. |
| prefer | Standing default `try` or `show`. Today's explicit mode has priority. |
| return | One agreed check on a different board. Object `{topic, due, through}`, with topic string and inclusive integer day bounds. Absent when completed or cancelled. |
| history | Array of interaction records, oldest first. Each has integer `day` no later than today, strings `board` and `topic`, and one `result` as below. History can include boards outside the candidate set. |

| result | Observation |
|---|---|
| alone | Found a sound move on the first uncued attempt. |
| miss | Wrong first uncued attempt. No later success recorded. |
| helped | Wrong first uncued attempt, then found a sound move after a hint. |
| shown | Explanation only. No test of independent performance. |
| declined | Skipped this position. No test of performance. |

## Response

| Field | Possible values |
|---|---|
| action | `try` (one voluntary turn), `show` (straight to explanation), `pass` (no board). |
| id | Selected card ID or null for pass. |
| seconds | Total reserved duration, zero for pass. |
| reason | One of `stop` (player ended), `time` (insufficient time for the requested format), `unavailable` (no eligible board), `request` (today's explicit target), `return` (agreed check), `continuation` (responding to previous coaching), `game` (personal game), `exercise` (vetted exercise). |
| opening | One of `move` (uncued move), `line` (show the consequence), `none` (pass). |

Example request

```json
{"day":7,"seconds":45,"cards":[
  {"id":"a","board":"x","game":"g","day":6,"topic":"p","ready":true,"tier":2,"show_s":12,"try_s":38},
  {"id":"b","board":"y","game":null,"day":0,"topic":"q","ready":true,"tier":1,"show_s":9,"try_s":30}
],"memory":{"return":{"topic":"q","due":7,"through":10},
"history":[{"day":4,"board":"w","topic":"q","result":"helped"}]}}
```
