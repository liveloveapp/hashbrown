"""Fetch the current workflow's evidence by ID and verify each ZIP before unpacking."""

from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from io import BytesIO
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile


def unpack(api, artifact, destination):
    """Use a fresh directory and never recreate links or overwrite earlier entries."""
    archive = subprocess.check_output(
        ["gh", "api", f"{api}/artifacts/{artifact['id']}/zip"]
    )
    if artifact.get("digest") != "sha256:" + sha256(archive).hexdigest():
        raise ValueError(f"Missing or mismatched SHA-256 for {artifact['name']}")
    with ZipFile(BytesIO(archive)) as bundle:
        for entry in bundle.infolist():
            path = Path(entry.filename)
            if (
                path.is_absolute()
                or ".." in path.parts
                or stat.S_ISLNK(entry.external_attr >> 16)
            ):
                raise ValueError("Unsafe archive member")
            if entry.is_dir():
                continue
            target = destination / path
            target.parent.mkdir(parents=True, exist_ok=True)
            with bundle.open(entry) as source, target.open("xb") as output:
                shutil.copyfileobj(source, output)
    print(f"Verified {artifact['name']} {artifact['digest']}")


def download(mode):
    """Select exact artifact names on this run. Publish the directory only after all succeed."""
    api = f"repos/{os.environ['GITHUB_REPOSITORY']}/actions"
    run = os.environ["GITHUB_RUN_ID"]
    root = Path(os.environ["RUNNER_TEMP"])
    if mode == "browser":
        output = root / "inventories"
        names = [
            f"dotnet-{suite}-{index}"
            for suite in ("candidate-cold-recovery", "source-browser")
            for index in range(1, 5)
        ]
    elif mode == "nuget":
        output = root / "qualified"
        names = ["dotnet-package-release"]
    else:
        raise ValueError("Unknown artifact selection")

    url = f"{api}/runs/{run}/artifacts?per_page=100"
    response = json.loads(subprocess.check_output(["gh", "api", url]))
    artifacts = response["artifacts"]
    if len(artifacts) != response["total_count"]:
        raise ValueError("Incomplete artifact listing")
    selected = []
    for name in names:
        matches = [a for a in artifacts if a["name"] == name]
        if len(matches) != 1 or matches[0]["expired"]:
            raise ValueError(f"Expected exactly one current {name} artifact")
        selected.append(matches[0])

    with TemporaryDirectory(dir=root) as staging:
        with ThreadPoolExecutor(max_workers=4) as pool:
            jobs = [
                pool.submit(
                    unpack,
                    api,
                    a,
                    Path(staging) / (a["name"] if mode == "browser" else ""),
                )
                for a in selected
            ]
            for job in jobs:
                job.result()
        Path(staging).rename(output)


if __name__ == "__main__":
    download(sys.argv[1])
