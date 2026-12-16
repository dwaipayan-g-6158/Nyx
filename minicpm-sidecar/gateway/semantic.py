"""Local MiniLM WordPiece encoding and cosine search; no persistent note cache."""
from functools import lru_cache
from pathlib import Path
import re
import sys
import unicodedata


@lru_cache(maxsize=1)
def encoder(folder):
    import onnxruntime as ort
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    session = ort.InferenceSession(str(folder / 'model_quantized.onnx'), options,
                                   providers=['CPUExecutionProvider'])
    words = (folder / 'vocab.txt').read_text('utf8').splitlines()
    return session, {word: i for i, word in enumerate(words)}


def tokenize(text, vocab):
    text = ''.join(c for c in unicodedata.normalize('NFD', text.lower())
                   if unicodedata.category(c) != 'Mn')
    ids = [vocab['[CLS]']]
    for word in re.findall(r'[^\W_]+|[^\w\s]|_', text):
        pieces = []
        start = 0
        while start < len(word):
            for end in range(min(len(word), start + 100), start, -1):
                subword = ('##' if start else '') + word[start:end]
                if subword in vocab:
                    pieces.append(vocab[subword])
                    start = end
                    break
            else:
                pieces = [vocab['[UNK]']]
                break
        ids.extend(pieces)
        if len(ids) >= 127:
            break
    return ids[:127] + [vocab['[SEP]']]


def embed(session, rows):
    import numpy as np
    ids = np.zeros((len(rows), max(map(len, rows))), dtype=np.int64)
    for i, row in enumerate(rows):
        ids[i, :len(row)] = row
    mask = (ids != 0).astype(np.int64)
    hidden = session.run(None, {'input_ids': ids, 'attention_mask': mask,
                                'token_type_ids': np.zeros_like(ids)})[0]
    vectors = np.einsum('bsh,bs->bh', hidden, mask.astype(hidden.dtype))
    vectors /= np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-9)
    return vectors


def rank(query, notes, folder=None):
    import numpy as np
    session, vocab = encoder(folder or Path(sys.executable).parent / 'minilm')
    rows = [tokenize(s, vocab) for s in [query, *notes]]
    # A long query should not pad every short note to its length.
    if len(notes) >= 3 and len(rows[0]) > 2 * max(map(len, rows[1:])):
        vectors = np.vstack((embed(session, rows[:1]), embed(session, rows[1:])))
    else:
        vectors = embed(session, rows)
    scores = vectors[1:] @ vectors[0]
    return [int(i) for i in np.argsort(-scores)[:3] if scores[i] >= 0.22]
