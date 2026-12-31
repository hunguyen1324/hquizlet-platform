from pathlib import Path
import subprocess,os,tempfile,hashlib,base64
root=Path(__file__).resolve().parents[4]
script="""
set -eu
test "$(tailscale ip -4)" = 100.95.74.107
test "$(uname -m)" = x86_64
command -v curl >/dev/null
hostname
free -m
df -h /
tmp=$(mktemp /usr/local/bin/rsscache.XXXXXX)
trap 'rm -f "$tmp"' EXIT
cat > "$tmp"
echo "DIGEST  $tmp" | sha256sum -c -
chmod 755 "$tmp"
mv "$tmp" /usr/local/bin/hquizlet-rsscache
cat >/etc/systemd/system/hquizlet-rsscache.service <<'UNIT'
[Unit]
Description=HQuizlet RSS cache
After=network-online.target
Wants=network-online.target
[Service]
DynamicUser=yes
ExecStart=/usr/local/bin/hquizlet-rsscache
Restart=on-failure
RestartSec=30
MemoryMax=96M
Environment=GOMEMLIMIT=64MiB
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable hquizlet-rsscache
systemctl restart hquizlet-rsscache
for i in $(seq 1 22); do
 if curl -fs http://127.0.0.1:8941/feed/ >/dev/null; then
  tailscale serve --bg --tcp=8941 tcp://127.0.0.1:8941
  tailscale serve status
  exit 0
 fi
 sleep 1
done
journalctl -u hquizlet-rsscache -n 10 --no-pager
exit 1
"""
with tempfile.TemporaryDirectory() as d:
    binary=Path(d)/"rsscache"
    subprocess.run(["go","build","-ldflags=-s -w","-o",str(binary),"./services/study/cmd/rsscache"],cwd=root,env=dict(os.environ,GOOS="linux",GOARCH="amd64",CGO_ENABLED="0"),check=True)
    payload=binary.read_bytes()
    encoded=base64.b64encode(script.replace("DIGEST",hashlib.sha256(payload).hexdigest()).encode()).decode()
    subprocess.run(["ssh","-T","-o","StrictHostKeyChecking=yes","-o","HostKeyAlias=100.95.74.107","root@2001:470:24:849::85",'bash -c "$(echo '+encoded+' | base64 -d)"'],input=payload,check=True)
