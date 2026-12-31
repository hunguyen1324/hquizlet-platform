"""Deploy one worker at a time. OpenSSH handles host verification and passwords."""
import hashlib
import base64
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WORKERS = ("2001:470:24:849::d0", "2001:470:24:849::2fe")
FILES = ("hq-tinyasr", "ja.tzf", "vi.tzf", "en-es-it-pt.tzf",
         "silero_vad.onnx", "tinylid.bin", "LICENSE-TinyASR")


def deploy():
    install = (ROOT / "install-worker.sh").read_text(encoding="utf-8")
    script = base64.b64encode(install.encode()).decode("ascii")
    with tempfile.TemporaryDirectory() as folder:
        bundle = Path(folder) / "worker.tar.gz"
        with tarfile.open(bundle, "w:gz", compresslevel=1) as archive:
            for name in FILES:
                archive.add(ROOT / "dist" / name, arcname=name)
            archive.add(ROOT.parent / "stt", arcname="stt")
            archive.add(ROOT / "dist" / "sample.wav", arcname="sample.wav")
        with bundle.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
            for ip in WORKERS:
                print(f"Deploying {ip} ...", flush=True)
                stream.seek(0)
                result = subprocess.run(
                    ["ssh", "-T", "-o", "StrictHostKeyChecking=yes",
                     "-o", "ConnectTimeout=15", "-o", "ServerAliveInterval=20",
                     "root@" + ip, f'bash -c "$(echo {script} | base64 -d)" deploy {ip} {digest}'],
                    stdin=stream)
                if result.returncode:
                    sys.exit(f"Deployment stopped at {ip}. Check SSH and worker logs.")


if __name__ == "__main__":
    deploy()
