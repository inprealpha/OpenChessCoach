"""One CPU thread and an ASCII WordPiece subset for the bundled English texts."""
from pathlib import Path
import functools
import hashlib
import re
import numpy as np

FILES = {
    "vocab.txt": "07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3",
    "model_quantized.onnx": "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
}
BASE = "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/"
REVISION = "751bff37182d3f1213fa05d7196b954e230abad9"


def get_model(folder):
    import urllib.request
    folder.mkdir(exist_ok=True)
    for name, expected in FILES.items():
        file = folder / name
        if file.exists():
            assert hashlib.sha256(file.read_bytes()).hexdigest() == expected, name
            continue
        path = "onnx/" + name if name.endswith("onnx") else name
        for rev in (REVISION, "main"):
            try:
                data = urllib.request.urlopen(BASE + rev + "/" + path, timeout=90).read()
            except OSError:
                if rev == "main":
                    raise
                continue
            assert hashlib.sha256(data).hexdigest() == expected, name
            file.write_bytes(data)
            break


class Encoder:
    def __init__(self, folder=Path(".")):
        import onnxruntime as ort
        for name, expected in FILES.items():
            assert hashlib.sha256((folder / name).read_bytes()).hexdigest() == expected, name
        self.vocab = {w: i for i, w in enumerate((folder / "vocab.txt").read_text().splitlines())}
        options = ort.SessionOptions()
        options.intra_op_num_threads = options.inter_op_num_threads = 1
        self.model = ort.InferenceSession(str(folder / "model_quantized.onnx"), options,
                                          providers=["CPUExecutionProvider"])

    @functools.lru_cache(maxsize=6000)
    def pieces(self, token):
        result = []
        start = 0
        while start < len(token):
            for end in range(len(token), start, -1):
                part = ("" if start == 0 else "##") + token[start:end]
                if part in self.vocab:
                    result.append(self.vocab[part])
                    start = end
                    break
            else:
                return [self.vocab["[UNK]"]]
        return result

    def tokens(self, text):
        assert text.isascii()
        tokens = re.findall(r"[a-z0-9]+|[^a-z0-9\s]", text.lower())
        ids = [part for w in tokens for part in self.pieces(w)]
        return [self.vocab["[CLS]"]] + ids[:254] + [self.vocab["[SEP]"]]

    def __call__(self, texts, batch=16):
        output = []
        for lo in range(0, len(texts), batch):
            piece_ids = [self.tokens(t) for t in texts[lo:lo + batch]]
            ids = np.zeros((len(piece_ids), max(map(len, piece_ids))), dtype="int64")
            for i, seq in enumerate(piece_ids):
                ids[i, :len(seq)] = seq
            mask = (ids != 0).astype("int64")
            h = self.model.run(None, {"input_ids": ids, "attention_mask": mask,
                                      "token_type_ids": np.zeros_like(ids)})[0]
            sums = (h * mask[..., None].astype("float32")).sum(1)
            output.append(sums / np.maximum(1e-10, np.linalg.norm(sums, axis=1, keepdims=True)))
        return np.vstack(output)


if __name__ == "__main__":
    import sys
    get_model(Path(sys.argv[1] if len(sys.argv) > 1 else "."))
