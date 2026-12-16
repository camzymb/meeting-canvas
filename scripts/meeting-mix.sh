#!/usr/bin/env bash
# Meeting mix: makes one virtual microphone out of your voice and the sound of your call.
#
#   bash meeting-mix.sh start   turn it on
#   bash meeting-mix.sh stop    turn it off and put everything back
#
# Your normal microphone and speakers keep working as before. Nothing is recorded or sent.

set -euo pipefail
STATE="${XDG_RUNTIME_DIR:-/tmp}/meeting-mix.modules"

command -v pactl >/dev/null || { echo "pactl is missing. Install it with: sudo apt install pulseaudio-utils"; exit 1; }

stop() {
  [ -f "$STATE" ] || { echo "Meeting mix is not running."; return 0; }
  # newest first, so nothing is removed while something still uses it
  tac "$STATE" | while read -r id; do pactl unload-module "$id" 2>/dev/null || true; done
  rm -f "$STATE"
  echo "Meeting mix is off."
}

start() {
  if [ -f "$STATE" ]; then
    if pactl list short sources | grep -q 'meeting_mix_mic'; then echo "Meeting mix is already on."; return 0; fi
    rm -f "$STATE"   # left over from before a restart
  fi
  local mic speaker
  mic="$(pactl get-default-source)"
  speaker="$(pactl get-default-sink)"
  if [[ "$mic" == *.monitor ]]; then echo "No microphone found. Choose one in Settings, Sound, then try again."; exit 1; fi

  trap 'echo "Something went wrong, undoing it."; stop' ERR
  # a silent mixing bowl
  pactl load-module module-null-sink sink_name=meeting_mix sink_properties=device.description=Meeting_mix_bowl >> "$STATE"
  # your voice goes in
  pactl load-module module-loopback source="$mic" sink=meeting_mix latency_msec=40 >> "$STATE"
  # the sound of the call goes in
  pactl load-module module-loopback source="$speaker.monitor" sink=meeting_mix latency_msec=40 >> "$STATE"
  # and it comes out as a microphone that Chrome can see
  pactl load-module module-remap-source master=meeting_mix.monitor source_name=meeting_mix_mic source_properties=device.description=Meeting_mix >> "$STATE"
  # keep your real microphone and speakers as the normal ones
  pactl set-default-source "$mic"
  pactl set-default-sink "$speaker"
  trap - ERR
  echo "Meeting mix is on. In Chrome, choose Meeting_mix as the microphone."
  echo "Have the call in Firefox or its own app, not in the same Chrome."
}

case "${1:-}" in
  start) start ;;
  stop)  stop ;;
  *) echo "Use: bash meeting-mix.sh start   or   bash meeting-mix.sh stop"; exit 1 ;;
esac
