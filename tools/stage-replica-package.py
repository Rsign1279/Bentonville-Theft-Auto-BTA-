#!/usr/bin/env python3
"""Verify the pinned public LFS release and stage local runtime assets."""

import argparse
import hashlib
import json
from pathlib import Path
from shutil import copyfileobj
import stat
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile


COMMIT = "41f67bf0161a3237450b7c4dbdb34364d307ca04"
RELEASE = "bta6-1c53c2cf925054341eb0"
ARCHIVE_SHA256 = "30fcae79b910c85c052a43457029d0ea4abbd2578882486a514bf24de00d4f11"
MANIFEST_SHA256 = "deea9368af901566ff562a9e1440a21436803c7e429def3cb5fb197579367b04"
PARTS = (
    ("stream-00.part", 80_000_000, "d75f3a05dc5f2de46407d957f918089f1a2fa20c1c707f852bda9791cbefb126"),
    ("stream-01.part", 80_000_000, "fed91fae81402dcef0978da08f5209f6a6fa92b4d60bf042c6880c00b05b9ecb"),
    ("stream-02.part", 1_014_125, "ed73f650b530fb44fe02b5c2dcfab134285921123b884dbaca66019cabc3d961"),
)
ROOT = Path(__file__).resolve().parent.parent


def assemble(distribution, archive):
    digest = hashlib.sha256()
    with archive.open("wb") as out:
        for name, expected_size, expected_hash in PARTS:
            part = distribution / name
            if part.stat().st_size != expected_size:
                raise ValueError(f"Wrong size for {part}. Run git lfs pull in the replica checkout.")
            part_digest = hashlib.sha256()
            with part.open("rb") as source:
                for block in iter(lambda: source.read(1 << 20), b""):
                    part_digest.update(block)
                    digest.update(block)
                    out.write(block)
            if part_digest.hexdigest() != expected_hash:
                raise ValueError(f"SHA-256 mismatch for {part}")
    if digest.hexdigest() != ARCHIVE_SHA256:
        raise ValueError("SHA-256 mismatch for the assembled replica release")


def extract(archive, staging):
    with ZipFile(archive) as package:
        manifest_bytes = package.read("manifest.json")
        if hashlib.sha256(manifest_bytes).hexdigest() != MANIFEST_SHA256:
            raise ValueError("SHA-256 mismatch for replica manifest")
        manifest = json.loads(manifest_bytes)
        if manifest["id"] != RELEASE or len(manifest["tiles"]) != 155:
            raise ValueError("Unexpected replica release or tile count")
        files = {name: (None, None) for name in ("manifest.json", "BTA6.md", "CREDITS.md", "SOURCES.md")}
        for tile in manifest["tiles"]:
            for key in ("near", "far", "collision", "data"):
                files[tile[key]] = (tile["bytes"][key], tile["sha256"][key])

        entries = package.namelist()
        if len(entries) != len(set(entries)):
            raise ValueError("Duplicate ZIP entries in replica release")
        for name, (expected_size, expected_hash) in files.items():
            relative = Path(name)
            item = package.getinfo(name)
            if relative.is_absolute() or ".." in relative.parts or item.is_dir() or stat.S_ISLNK(item.external_attr >> 16):
                raise ValueError(f"Unsafe ZIP entry {name}")
            if expected_size is not None and item.file_size != expected_size:
                raise ValueError(f"Wrong file size for {name}")
            destination = staging / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            with package.open(item) as source, destination.open("xb") as target:
                copyfileobj(source, target)
            if expected_hash is not None:
                with destination.open("rb") as target:
                    if hashlib.file_digest(target, "sha256").hexdigest() != expected_hash:
                        raise ValueError(f"SHA-256 mismatch for {name}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Path to the pinned Bentonville-3d checkout")
    parser.add_argument("--output", type=Path, default=ROOT / "public/replica/v1", help="Destination for local assets")
    args = parser.parse_args()
    source = args.source.resolve()
    commit = subprocess.check_output(["git", "-C", str(source), "rev-parse", "HEAD"], text=True).strip()
    if commit != COMMIT:
        parser.error(f"Expected upstream commit {COMMIT}, found {commit}")
    destination = args.output.absolute()
    if destination.exists() or destination.is_symlink():
        parser.error(f"{destination} already exists. Run the package verifier or choose a new output path.")

    destination.parent.mkdir(parents=True, exist_ok=True)
    try:
        with TemporaryDirectory(prefix=".replica-stage-", dir=destination.parent) as temp:
            scratch = Path(temp)
            archive = scratch / "release.zip"
            staging = scratch / "v1"
            assemble(source / "streaming/distribution", archive)
            extract(archive, staging)
            staging.rename(destination)
    except (OSError, ValueError) as error:
        parser.exit(1, f"Replica staging failed: {error}\n")
    print(f"Staged {RELEASE} at {destination}")


if __name__ == "__main__":
    main()
