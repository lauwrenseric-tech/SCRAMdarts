# How the caller was made

The app does not need anything in this folder. It is here so the recordings can be made again.

1. `patch.py` opens up the timing, pitch and energy of the Kokoro model (`kokoro.onnx`, `voices.bin`).
2. `make.py` says each total, stretching and raising the shouts; `master.py` adds compression and the arena echo.
   `all.py` runs both for every total and has a speech recogniser (`asr.py`) listen to each one.
3. `soften.py` holds back harsh "t" and "s" sounds.
4. `crowd.py` cuts the crowds from the two recordings named in `sounds-license.txt`.
5. `pack.py` writes `calls.bin` and `calls.js`.
