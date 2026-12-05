#!/usr/bin/env python3
"""Pack src/ into dist/lt-lite-<version>.xpi. No dependencies."""
import json
import pathlib
import zipfile

root = pathlib.Path(__file__).resolve().parent
src = root / "src"
version = json.loads((src / "manifest.json").read_text(encoding="utf-8"))["version"]
dist = root / "dist"
dist.mkdir(exist_ok=True)
out = dist / f"lt-lite-{version}.xpi"

with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for f in sorted(src.rglob("*")):
        if f.is_file():
            z.write(f, f.relative_to(src).as_posix())

print(out)
