"""Fetch the current workflow's evidence by ID and verify each ZIP before unpacking."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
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


def list_run_items(url, key):
    """Collect every page, including older uploads retained across partial retries."""
    pages = json.loads(
        subprocess.check_output(["gh", "api", url, "--paginate", "--slurp"])
    )
    items = [item for page in pages for item in page[key]]
    if not pages or any(page["total_count"] != len(items) for page in pages):
        raise ValueError(f"Incomplete {key} listing")
    return items


def download(mode):
    """Select exact artifact names on this run. Publish the directory only after all succeed."""
    api = f"repos/{os.environ['GITHUB_REPOSITORY']}/actions"
    run = os.environ["GITHUB_RUN_ID"]
    root = Path(os.environ["RUNNER_TEMP"])
    if mode == "browser":
        output = root / "inventories"
        producers = {}
        for first in range(1, 5):
            second = first + 4
            pair = f".NET candidate cold recovery ({first} + {second})"
            for shard in (first, second):
                producers[f"dotnet-candidate-cold-recovery-{shard}"] = pair
            producers[f"dotnet-source-browser-{first}"] = (
                f".NET full source browser qualification ({first})"
            )
    elif mode == "nuget":
        output = root / "qualified"
        producers = {"dotnet-package-release": "Qualify exact release archives"}
    else:
        raise ValueError("Unknown artifact selection")

    url = f"{api}/runs/{run}/artifacts?per_page=100"
    artifacts = list_run_items(url, "artifacts")
    # A partial rerun retains both old artifacts and unchanged successful jobs.
    # Bind each upload to its own producer, never just the newest ZIP by name.
    jobs = None
    if int(os.environ.get("GITHUB_RUN_ATTEMPT", "1")) > 1:
        url = f"{api}/runs/{run}/jobs?per_page=100&filter=latest"
        jobs = list_run_items(url, "jobs")

    selected = []
    for name, producer in producers.items():
        matches = [a for a in artifacts if a["name"] == name]
        if jobs is not None:
            owners = [job for job in jobs if job["name"] == producer]
            if len(owners) != 1 or owners[0]["conclusion"] != "success":
                raise ValueError(f"Expected exactly one successful producer for {name}")
            start = datetime.fromisoformat(owners[0]["started_at"])
            end = datetime.fromisoformat(owners[0]["completed_at"])
            matches = [
                a for a in matches if start <= datetime.fromisoformat(a["created_at"]) <= end
            ]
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
