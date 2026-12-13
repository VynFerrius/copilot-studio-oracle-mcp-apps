#!/bin/bash
set -euo pipefail
install -d -m 700 /opt/oracle-finance
cat > /etc/systemd/system/oracle-demo-expiry.service <<'EOF'
[Unit]
Description=Deallocate temporary Oracle demo VM
[Service]
Type=oneshot
ExecStart=/bin/bash /opt/oracle-finance/deallocate.sh
Restart=on-failure
RestartSec=60
EOF
cat > /etc/systemd/system/oracle-demo-expiry.timer <<'EOF'
[Unit]
Description=Expire Oracle demo after 48 hours
[Timer]
OnCalendar=__EXPIRY__
Persistent=true
Unit=oracle-demo-expiry.service
[Install]
WantedBy=timers.target
EOF
chmod 700 /opt/oracle-finance/deallocate.sh
systemctl daemon-reload
systemctl enable --now oracle-demo-expiry.timer
systemctl list-timers oracle-demo-expiry.timer --no-pager
