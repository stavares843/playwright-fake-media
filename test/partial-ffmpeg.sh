#!/bin/sh
# Passes the version check, then writes part of its output and fails, as a crash mid-conversion would.
for arg; do last=$arg; done
[ "$last" = -version ] && exit 0
echo partial > "$last"
exit 1
