"""Exercise two browsers across the actual SQLite and web application upgrade."""

import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
BASE = "992c0481cd344c590e56a1692b4985f7225dc946"
HEAD = "25fbefac5865d44adf2f34b0ed95613eb7a1236c"
MODEL_SHA = "10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9"
PACKAGE_SHA = "ba1d6394e55ed96213d43e300c45e4447262c4a3b9385d031f3a08e4d4c932b6"


def check(path, expected):
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError(f"Unexpected SHA-256 for {path.name}")


def build(repo, commit, folder, env):
    folder.mkdir()
    with subprocess.Popen(["git", "archive", commit], cwd=repo, stdout=subprocess.PIPE) as p:
        with tarfile.open(fileobj=p.stdout, mode="r|") as tree:
            tree.extractall(folder, filter="data")
        if p.wait():
            raise RuntimeError(f"Could not extract {commit}")

    if (folder / "package-lock.json").read_bytes() != (repo / "package-lock.json").read_bytes():
        raise ValueError("Use the pinned repository and npm ci for this experiment.")
    modules = folder / "node_modules"
    (modules / "@chess-coach").mkdir(parents=True)
    for package in (repo / "node_modules").iterdir():
        if package.name not in ("@chess-coach", "openchesscoach"):
            (modules / package.name).symlink_to(package)
    for name in ("web", "shared"):
        (modules / "@chess-coach" / name).symlink_to(folder / "packages" / name)
    (modules / "openchesscoach").symlink_to(folder / "packages/backend")
    subprocess.run(["npm", "run", "build"], cwd=folder, env=env, check=True, stdout=subprocess.DEVNULL)


def replay(temp, args):
    repo = args.repo.resolve()
    env = dict(os.environ, TMPDIR=str(temp), HOME=str(temp / "home"), NO_COLOR="1",
               CHESS_COACH_VERIFY_DIR=str(temp / "verify"), CHESS_COACH_DATA_DIR=str(temp / "unused"),
               CHESS_COACH_EVIDENCE_DIR=str(temp / "evidence"))
    # Resolve Playwright's Linux cache before isolating HOME.
    env.setdefault("PLAYWRIGHT_BROWSERS_PATH", str(Path(os.getenv("XDG_CACHE_HOME", Path.home() / ".cache")) / "ms-playwright"))
    env.pop("DEBUG", None)
    env.pop("PWDEBUG", None)
    (temp / "home").mkdir()
    (temp / "bin").mkdir()
    standin = temp / "bin/claude"
    standin.write_text("#!/bin/sh\necho '{\"loggedIn\":true}'\n")
    standin.chmod(0o700)
    model = temp / "Previous player/models/maia3-5m-10ab0eee.onnx"
    model.parent.mkdir(parents=True)
    shutil.copyfile(args.model, model)
    check(model, MODEL_SHA)
    shutil.copyfile(HERE / "second.pgn", temp / "second.pgn")

    old = temp / "main"
    build(repo, BASE, old, env)
    shutil.copyfile(HERE / "upgrade.mjs", old / "upgrade.mjs")
    pkg = temp / "OpenChessCoach Upgrade"
    pkg.mkdir()
    env["PKGROOT"] = str(pkg)
    if args.package:
        print("Using the GitHub package", flush=True)
        artifact = temp / "from-release.tgz"
        shutil.copyfile(args.package, artifact)
        check(artifact, PACKAGE_SHA)
    else:
        print("Rebuilding the PR commit locally", flush=True)
        new = temp / "after"
        build(repo, HEAD, new, env)
        subprocess.run(["npm", "pack", "-w", "packages/backend", "--pack-destination", str(pkg), "--silent"],
                       cwd=new, env=env, check=True)
        artifact, = pkg.glob("openchesscoach-*.tgz")
    with tarfile.open(artifact, "r:gz") as package:
        package.extractall(pkg, filter="data")
    (pkg / "node_modules").symlink_to(repo / "node_modules")
    subprocess.run(["node", "upgrade.mjs"], cwd=old, env=env, check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("repo", type=Path, help="OpenChessCoach repository with npm ci dependencies")
    parser.add_argument("model", type=Path, help="Maia-3 5M ONNX file")
    parser.add_argument("--package", type=Path, help="npm tarball from Release run 49450056908")
    with TemporaryDirectory(prefix="occ-upgrade-") as folder:
        replay(Path(folder), parser.parse_args())
