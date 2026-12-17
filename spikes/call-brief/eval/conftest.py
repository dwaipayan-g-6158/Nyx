"""Make the gateway package and this folder importable when pytest runs from minicpm-sidecar."""

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SIDECAR = HERE.parents[2] / "minicpm-sidecar"
for p in (str(HERE), str(SIDECAR)):
    if p not in sys.path:
        sys.path.insert(0, p)
