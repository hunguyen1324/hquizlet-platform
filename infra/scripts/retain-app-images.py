import argparse
import re
import subprocess
from pathlib import Path


SERVICES = "web gateway auth study quiz class payment file".split()
PREFIX = "ghcr.io/hunguyen1324/hquizlet-platform-"


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True).splitlines()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("current")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    inventory = set(docker("image", "ls", "--format", "{{.Repository}}:{{.Tag}}"))
    running = set(docker("ps", "--format", "{{.Image}}"))
    protected = set(docker("ps", "-a", "--format", "{{.Image}}"))
    releases = {}
    for folder in sorted(Path("deploy-backups").iterdir(),
                         key=lambda path: path.stat().st_mtime_ns, reverse=True):
        if not folder.is_dir() or not re.fullmatch("[0-9a-f]{40}", folder.name):
            continue
        refs = {PREFIX + service + ":" + folder.name for service in SERVICES}
        if refs <= inventory:
            releases[folder.name] = refs

    tags = list(releases)
    if not tags or tags[0] != args.current or not releases[args.current] <= running:
        raise SystemExit("Skipping cleanup: latest complete release is not active")
    print("Keeping:", *tags[:4], flush=True)
    stale = [ref for tag in tags[4:] for ref in sorted(releases[tag] - protected)]
    print("Old image tags:", len(stale), flush=True)
    if args.apply and stale:
        subprocess.run(["docker", "image", "rm", *stale], check=True,
                       stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    main()
