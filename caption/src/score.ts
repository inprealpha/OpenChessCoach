// The experiment only needs the two move sequences and their labels.
import type { LineMove } from '@chess-coach/shared/engine-lines';
export interface Option { moves: LineMove[]; played: boolean; best: boolean }
