"""Execute the project in fresh kernels and protect the original preparation files."""

import argparse
import hashlib
from pathlib import Path
import shutil
import tempfile

import nbformat
from nbclient import NotebookClient


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "data/processed/satellite_spaceweather_prepared.csv"


def execute(path, working_directory, save=False):
    notebook = nbformat.read(path, as_version=4)
    NotebookClient(
        notebook, timeout=600, kernel_name="python3",
        resources={"metadata": {"path": str(working_directory)}},
    ).execute()
    if save:
        nbformat.write(notebook, path)
    print(f"Executed {path.name}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", type=int, choices=range(1, 8), default=1)
    parser.add_argument("--save-outputs", action="store_true", help="Update outputs in notebooks 03–07.")
    args = parser.parse_args()
    notebooks = sorted((ROOT / "notebooks").glob("0[1-7]_*.ipynb"))
    assert len(notebooks) == 7
    original_digest = hashlib.sha256(SOURCE.read_bytes()).hexdigest()
    if args.start <= 2:
        with tempfile.TemporaryDirectory(prefix="weather-verify-", dir=ROOT / ".venv" if (ROOT / ".venv").exists() else ROOT) as directory:
            scratch = Path(directory)
            shutil.copytree(ROOT / "data/raw", scratch / "data/raw")
            for path in notebooks[args.start - 1:2]:
                execute(path, scratch)
            import pandas as pd
            pd.testing.assert_frame_equal(pd.read_csv(SOURCE), pd.read_csv(scratch / SOURCE.relative_to(ROOT)),
                                          check_exact=False, rtol=1e-10, atol=1e-12)
            print("Scratch preparation reproduces the supplied CSV values.", flush=True)
    for path in notebooks[max(args.start - 1, 2):]:
        execute(path, ROOT, save=args.save_outputs)
    assert hashlib.sha256(SOURCE.read_bytes()).hexdigest() == original_digest


if __name__ == "__main__":
    main()
