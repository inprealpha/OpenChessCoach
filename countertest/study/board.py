"""Draw the initial chess diagram. Optional dependency matplotlib."""

from pathlib import Path
from proof import chess, ROOT
import matplotlib

matplotlib.use("Agg")
from matplotlib import pyplot as plt, patches


def draw():
    p = chess.Board(ROOT)
    f = plt.figure(figsize=(4.5, 4.5), dpi=168, facecolor="#ffffff")
    ax = f.add_axes([0, 0, 1, 1])
    ax.set_aspect("equal")
    ax.set_xlim(-0.50, 8.12)
    ax.set_ylim(-0.50, 8.12)
    ax.axis("off")
    for i in range(8):
        for j in range(8):
            color = "#78a195" if (i + j) % 2 == 0 else "#f0ebd9"
            ax.add_patch(patches.Rectangle((i, j), 1, 1, facecolor=color, edgecolor=color, lw=0.5))
            piece = p.piece_at(chess.square(i, j))
            if piece:
                glyph = piece.unicode_symbol()
                for text, shade in (
                    [(piece.unicode_symbol(invert_color=True), "#fffef9"), (glyph, "#102d35")]
                    if piece.color
                    else [(glyph, "#102d35")]
                ):
                    ax.text(
                        i + 0.5,
                        j + 0.465,
                        text,
                        ha="center",
                        va="center",
                        fontsize=33,
                        fontfamily="DejaVu Sans",
                        color=shade,
                    )
        for x, y, s in [(-0.245, i + 0.5, str(i + 1)), (i + 0.5, -0.25, "abcdefgh"[i])]:
            ax.text(
                x,
                y,
                s,
                ha="center",
                va="center",
                fontsize=9,
                fontfamily="DejaVu Sans",
                weight="bold",
                color="#32575b",
            )
    f.savefig(Path(__file__).with_name("rook-position.png"), metadata={"Software": "matplotlib"})
    plt.close(f)


if __name__ == "__main__":
    draw()
