#!/usr/bin/env bash
# smallcloud's page, before SMA-120: one type, and three tabs
. "$(dirname "$0")/lib.sh"; login
ID=$(idea '138 GB'); request build_log; echo "answer $(answer single)"
go ''; state; shot before-1-one-type.png
go '?view=series'; state; shot before-2-empty-type.png
A set viewport 390 844 >/dev/null; go ''; shot before-3-phone.png
