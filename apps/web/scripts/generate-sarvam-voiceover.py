"""Optional Sarvam AI (bulbul) voiceover swap script.

Set SARVAM_API_KEY in your environment (never commit keys), then run:
    python apps/web/scripts/generate-sarvam-voiceover.py

Overwrites apps/web/public/audio/vo-*.mp3 (or .wav) with Sarvam AI audio.
"""
from __future__ import annotations

import base64
import json
import os
import urllib.request
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "audio"
API_KEY = os.environ.get("SARVAM_API_KEY", "").strip()
SPEAKER = os.environ.get("SARVAM_SPEAKER", "anushka")

CHAPTERS = [
    ("vo-01-intro.mp3", "Stop letting AI code unfinished Jira tickets! Meet DevFlow."),
    (
        "vo-02-problem.mp3",
        "Unchecked tickets burn credits fast. One hidden blocker traps your agent in endless retries.",
    ),
    (
        "vo-03-gate.mp3",
        "DevFlow checks every ticket first. Ready passes through, blocked halts early, and vague asks for clarity.",
    ),
    (
        "vo-04-credits.mp3",
        "It loads compact cited context and keeps decisions fresh across sessions.",
    ),
    ("vo-05-security.mp3", "OAuth 2.1, encrypted vaults, read only by default."),
    ("vo-06-connect.mp3", "Ship verified code. Connect DevFlow today!"),
]


def synthesize(filename: str, text: str) -> None:
    payload = json.dumps(
        {
            "inputs": [text],
            "target_language_code": "en-IN",
            "speaker": SPEAKER,
            "model": "bulbul:v2",
            "pace": 1.08,
            "speech_sample_rate": 22050,
            "enable_preprocessing": True,
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        "https://api.sarvam.ai/text-to-speech",
        data=payload,
        headers={
            "Content-Type": "application/json",
            "api-subscription-key": API_KEY,
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        body = json.loads(resp.read().decode("utf-8"))
    audio_b64 = body["audios"][0]
    target = OUT_DIR / filename
    target.write_bytes(base64.b64decode(audio_b64))
    print(f"Wrote {target} ({target.stat().st_size} bytes)")


def main() -> None:
    if not API_KEY:
        raise SystemExit("Set SARVAM_API_KEY in your environment first.")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for filename, text in CHAPTERS:
        synthesize(filename, text)


if __name__ == "__main__":
    main()
