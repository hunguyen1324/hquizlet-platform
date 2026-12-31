#!/usr/bin/env bash
set -euo pipefail
ip=$1
digest=$2
base=/opt/hquizlet-stt
test -x "$base/stt"
pid=$(pgrep -x -u hqstt stt)
test "$(readlink /proc/"$pid"/exe)" = "$base/stt"
unit=$(awk -F/ '/\.service$/ {print $NF;exit}' "/proc/$pid/cgroup")
[[ "$unit" == *.service ]]
test "$(systemctl show -p MainPID --value "$unit")" = "$pid"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cat > "$work/worker.tar.gz"
printf '%s  %s\n' "$digest" "$work/worker.tar.gz" | sha256sum -c -
tar -xzf "$work/worker.tar.gz" -C "$work"
chmod 755 "$work" "$work/hq-tinyasr" "$work/stt"
chmod 644 "$work"/*.tzf "$work"/*.bin "$work"/*.onnx "$work/sample.wav"
ffmpeg -nostdin -v error -i "$work/sample.wav" -vn -ar 16000 -ac 1 -f s16le "$work/sample.pcm"
chmod 644 "$work/sample.pcm"
mkdir "$work/test"
chown hqstt "$work/test"
runuser -u hqstt -- "$work/hq-tinyasr" "$work" auto "$work/sample.pcm" "$work/test/sample.srt"
grep -q '学校' "$work/test/sample.srt"
health() {
  python3 - "$ip" "$unit" "$1" <<'PY'
import http.client, json, ssl, subprocess, sys, time
from pathlib import Path
ip, unit, phase = sys.argv[1:]
for _ in range(15):
    try:
        pid = subprocess.check_output(["systemctl","show","-p","MainPID","--value",unit],text=True).strip()
        env = dict(s.split("=",1) for s in Path("/proc/"+pid+"/environ").read_bytes().decode().split("\0") if "=" in s)
        assert env.get("STT_ROLE","worker") == "worker"
        ctx = ssl.create_default_context(cafile=env.get("STT_TLS_CERT","/etc/hquizlet-stt/cert.pem"))
        c = http.client.HTTPSConnection(ip,8090,timeout=3,context=ctx)
        c.request("GET","/healthz",headers={"Authorization":"Bearer "+env["STT_TOKEN"]})
        data = json.load(c.getresponse())
        if data["status"] != "ok" or (phase=="before" and data["busy"]):
            sys.exit("Worker busy or unhealthy")
        if phase=="after" and data.get("engine")!="tinyasr":
            sys.exit("TinyASR did not start")
        print(ip,phase,data)
        break
    except (OSError,KeyError,http.client.HTTPException):
        time.sleep(1)
else:
    sys.exit("Worker health check failed")
PY
}
health before
release=$(mktemp -d "$base/tinyasr.XXXXXX")
chmod 755 "$release"
install -m755 "$work/hq-tinyasr" "$release/"
install -m644 "$work"/*.tzf "$work"/*.bin "$work"/*.onnx "$work/LICENSE-TinyASR" "$release/"
cfg=/etc/hquizlet-stt/service.env
backup=$(mktemp -d "$base/rollback.XXXXXX")
cp -p "$base/stt" "$cfg" "$backup/"
echo "Backup: $backup"
rollback() {
  trap - ERR
  cp -p "$backup/service.env" "$cfg"
  cp -p "$backup/stt" "$base/stt.restore"
  mv "$base/stt.restore" "$base/stt"
  systemctl restart "$unit"
  echo "Restored previous worker" >&2
  exit 1
}
trap rollback ERR
install -m755 "$work/stt" "$base/stt.new"
mv "$base/stt.new" "$base/stt"
sed -i '/^STT_ENGINE=/d; /^STT_TINYASR_DIR=/d' "$cfg"
printf '\nSTT_ENGINE=tinyasr\nSTT_TINYASR_DIR=%s\n' "$release" >> "$cfg"
systemctl restart "$unit"
health after
trap - ERR
