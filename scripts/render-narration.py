"""Render padded British-English narration tracks for the narrated POC demo."""

import asyncio
import json
import subprocess
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parents[1]
VIDEO = ROOT / "video"
RAW = VIDEO / ".narration"
VOICE = "en-GB-RyanNeural"


async def main():
    segments = json.loads((ROOT / "demo-assets/narrated-demo.json").read_text())
    RAW.mkdir(parents=True, exist_ok=True)
    wav_files = []
    for index, segment in enumerate(segments):
        mp3 = RAW / f"{index:02d}.mp3"
        wav = RAW / f"{index:02d}.wav"
        await edge_tts.Communicate(segment["narration"], VOICE, rate="-4%").save(str(mp3))
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(mp3), "-af", "apad",
                "-t", str(segment["seconds"]), "-ar", "48000", str(wav),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        wav_files.append(wav)
    listing = RAW / "concat.txt"
    listing.write_text("".join(f"file '{path}'\n" for path in wav_files))
    subprocess.run(
        [
            "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(listing),
            "-c:a", "aac", "-b:a", "192k", str(VIDEO / "qeemahflow-narrated-demo-audio.m4a"),
        ],
        check=True,
    )


if __name__ == "__main__":
    asyncio.run(main())
