/** Run with node check_chess.mjs and chessops 0.15.1 installed. */
import assert from "node:assert/strict"
import { Chess } from "chessops/chess"
import { makeSan, parseSan } from "chessops/san"
import { makeFen } from "chessops/fen"

function replay(line) {
  const board = Chess.default()
  for (const san of line.split(" ")) {
    const move = parseSan(board, san)
    assert.ok(move && board.isLegal(move), `Illegal move ${san} in ${line}`)
    assert.equal(makeSan(board, move), san)
    board.play(move)
  }
  return board
}

function moves(pos) {
  const result = []
  for (const [from, dests] of pos.allDests()) {
    for (const to of dests) {
      const isPromotion = pos.board.get(from).role === "pawn" && (to < 8 || to >= 56)
      for (const promotion of isPromotion ? ["queen", "rook", "knight", "bishop"] : [undefined]) {
        const move = {from, to, promotion}
        assert.ok(pos.isLegal(move))
        const after = pos.clone()
        after.play(move)
        result.push({san: makeSan(pos, move), after})
      }
    }
  }
  return result
}

function mates(pos) {
  return moves(pos).filter(x => x.after.isCheckmate()).map(x => x.san).sort()
}

const cases = [
  { bishop: "Bc4", finish: "Qxf7#", replies: [], wins: ["Qxf7#"] },
  { bishop: "Be2", finish: "Qxf7+", replies: ["Kxf7"], wins: [] }
]
for (const {bishop, finish, replies, wins} of cases) {
  const opening = `e4 e5 Qh5 Nc6 ${bishop}`
  const candidate = `${opening} Nf6`
  const after = replay(candidate)
  const afterCheck = replay(`${candidate} ${finish}`)
  assert.deepEqual(mates(after), wins)
  assert.deepEqual(moves(afterCheck).map(x => x.san).sort(), replies)
  if (replies.length) replay(`${candidate} ${finish} ${replies[0]}`)
  // This narrow predicate certifies only whether a move permits mate in one.
  const all = moves(replay(opening))
  const allowingMate = all.filter(x => mates(x.after).length > 0).map(x => x.san).sort()
  assert.equal(all.length, 28)
  assert.equal(allowingMate.length, bishop === "Bc4" ? 20 : 0)
  console.log(JSON.stringify({
    candidate, fen: makeFen(after.toSetup()), mates: wins, check: finish, replies,
    blackLegalMoves: all.length, allowingMate
  }, null, 2))
}
assert.deepEqual(mates(replay("e4 e5 Qh5 Nc6 Bc4 g6")), [])
