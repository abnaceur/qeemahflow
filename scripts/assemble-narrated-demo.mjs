import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const customer = process.env.CUSTOMER_PRESENTATION === 'true';
const folder = customer
  ? 'video/.customer-narration'
  : 'video/.complete-narration';
const stem = customer
  ? 'video/qeemahflow-customer-presentation'
  : 'video/qeemahflow-complete-demo';
const timings = JSON.parse(readFileSync(`${folder}/timings.json`));
const segments = JSON.parse(readFileSync(`${folder}/segments.json`));
if (timings.length !== segments.length) throw new Error('Incomplete recording');
const args = ['-y', '-i', `${stem}-screen.webm`];
for (const { index } of timings)
  args.push('-i', `${folder}/${String(index).padStart(2, '0')}.mp3`);
const filters = timings.map(
  ({ start }, i) =>
    `[${i + 1}:a]adelay=${Math.round(start * 1000)}:all=1[a${i}]`,
);
filters.push(
  timings.map((_, i) => `[a${i}]`).join('') +
    `amix=inputs=${timings.length}:normalize=0[audio]`,
);
const formulaScene = timings.find((t) => t.index === 6);
filters.push(
  `[0:v]drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:textfile=video/formula-overlay.txt:fontcolor=white:fontsize=18:line_spacing=8:box=1:boxcolor=0x07131f@0.96:boxborderw=12:x=300:y=90:enable='between(t,${formulaScene.start + 4},${formulaScene.start + segments[6].seconds})'[video]`,
);
args.push(
  '-filter_complex',
  filters.join(';'),
  '-map',
  '[video]',
  '-map',
  '[audio]',
  '-c:v',
  'libx264',
  '-preset',
  'veryfast',
  '-crf',
  '21',
  '-c:a',
  'aac',
  '-b:a',
  '192k',
  '-movflags',
  '+faststart',
  '-t',
  String(timings.at(-1).start + segments.at(-1).seconds + 0.75),
  `${stem}.mp4`,
);
execFileSync('ffmpeg', args, { stdio: 'inherit' });
const timestamp = (seconds) =>
  new Date(Math.round(seconds * 1000))
    .toISOString()
    .slice(11, 23)
    .replace('.', ',');
writeFileSync(
  `${stem}.srt`,
  timings
    .map(
      ({ index, start }, i) =>
        `${i + 1}\n${timestamp(start)} --> ${timestamp(start + segments[index].seconds)}\n${segments[index].caption}\n`,
    )
    .join('\n'),
);
if (customer) {
  writeFileSync(
    `${stem}-script.md`,
    '# Al Noor customer presentation\n\nVoice: en-GB-SoniaNeural, synthetic British female; varied rate and pitch.\n\n' +
      segments
        .map((s, i) => `## ${i + 1}. ${s.caption}\n\n${s.narration}\n`)
        .join('\n'),
  );
  writeFileSync(
    `${stem}-narration.srt`,
    timings
      .map(
        ({ index, start }, i) =>
          `${i + 1}\n${timestamp(start)} --> ${timestamp(start + segments[index].seconds)}\n${segments[index].narration}\n`,
      )
      .join('\n'),
  );
}
