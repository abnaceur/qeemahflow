"""Generate British neural narration, without truncating speech."""
import asyncio
import json
import subprocess
from pathlib import Path
import edge_tts
import os

ROOT = Path(__file__).resolve().parents[1]

async def main():
    stakeholder = os.environ.get('STAKEHOLDER_PRESENTATION') == 'true'
    customer = stakeholder or os.environ.get('CUSTOMER_PRESENTATION') == 'true'
    segments = json.loads((ROOT / ('demo-assets/stakeholder-presentation.json' if stakeholder else 'demo-assets/customer-presentation.json' if customer else 'demo-assets/complete-demo.json')).read_text())
    folder = ROOT / ('video/.stakeholder-narration' if stakeholder else 'video/.customer-narration' if customer else 'video/.complete-narration')
    folder.mkdir(parents=True, exist_ok=True)
    for index, segment in enumerate(segments):
        target = folder / f'{index:02d}.mp3'
        if index < int(os.environ.get('NARRATION_START', '0')):
            duration = float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',str(target)], text=True))
            segment['seconds'] = max(segment['seconds'], duration + 1.5)
            continue
        # Neural prosody supplies natural sentence contours; small rate variation
        # differentiates explanation, action and the concluding handover.
        rate = '-5%' if index in (6, 10) else '-2%' if index in (0, 12) else '-3%'
        voice = 'en-GB-SoniaNeural' if customer else 'en-GB-RyanNeural'
        pitch = '+2Hz' if customer and index in (0, 6, 12) else '-1Hz' if customer and index in (5, 10) else '+0Hz'
        if stakeholder:
            voice = 'en-US-AvaNeural'
            rate = '+2%' if index in (0, 1, 2, 12) else '-3%' if index in (6, 10, 14) else '+0%'
            pitch = '+2Hz' if index in (0, 11, 12) else '+0Hz'
        temporary = folder / f'{index:02d}.pending.mp3'
        metadata = folder / f'{index:02d}.words.jsonl'
        for attempt in range(3):
            try:
                await asyncio.wait_for(edge_tts.Communicate(segment['narration'], voice, rate=rate, pitch=pitch, boundary='WordBoundary').save(str(temporary), str(metadata) if stakeholder else None), timeout=75)
                temporary.replace(target)
                break
            except Exception as error:
                print(f'{index}: retry {attempt + 1}: {type(error).__name__}', flush=True)
                if attempt == 2:
                    raise
        duration = float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',str(target)], text=True))
        segment['seconds'] = max(segment['seconds'], duration + 1.5)
        print(f'{index}: {duration:.1f}s narration, {segment["seconds"]:.1f}s scene', flush=True)
    (folder / 'segments.json').write_text(json.dumps(segments, indent=2))

if __name__ == '__main__':
    asyncio.run(main())
