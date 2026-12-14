# Project rules

Keep the runtime readable and dependency-free. Preserve the exact fetch
return value, normal playback and the top-level HTTPS origin guard. Never
replay synthesis, inspect credentials, upload audio or add privileged bridges.
Use synthetic fixtures only. Avoid HARs, account data and live requests.

Run node --test, python3 tools/package.py and web-ext lint -s extension.
Retest the packaged ZIP after runtime changes. Document what was actually
tested. Keep the baseline tag. No publication, signing, public repo or
developer agreements without the owner's explicit approval.
