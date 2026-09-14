import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  existsSync,
  statSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const folder = 'video/.stakeholder-narration';
const stem = 'video/qeemahflow-stakeholder-presentation';
const raw = `${stem}-screen.webm`;
const segments = JSON.parse(readFileSync(`${folder}/segments.json`));
const timings = JSON.parse(readFileSync(`${folder}/timings.json`));
assert.equal(timings.length, segments.length, 'Incomplete browser journey');
assert.equal(new Set(timings.map((t) => t.index)).size, segments.length);
mkdirSync(`${folder}/clips`, { recursive: true });
const duration = (file) =>
  Number(
    execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=nw=1:nk=1',
        file,
      ],
      { encoding: 'utf8' },
    ),
  );
const stamp = (seconds) =>
  new Date(Math.round(seconds * 1000))
    .toISOString()
    .slice(11, 23)
    .replace('.', ',');
const edit = [];
let cursor = 0;
for (let position = 0; position < timings.length; position++) {
  const take = timings[position];
  const segment = segments[take.index];
  const voice = `${folder}/${String(take.index).padStart(2, '0')}.mp3`;
  const voiceSeconds = duration(voice);
  // Remove padded trailing silence, but retain any action that overran its
  // planned scene length (for example a slow evidence scan or file upload).
  const recordedLength = take.end - take.start;
  const shortenEvidenceWait =
    take.index === 3 && recordedLength > voiceSeconds + 2;
  const length =
    !shortenEvidenceWait && recordedLength > segment.seconds + 0.5
      ? recordedLength
      : Math.min(recordedLength, voiceSeconds + 1.5);
  assert(length >= voiceSeconds + 1, 'Scene would cut narration');
  const chapterFile = `${folder}/clips/chapter-${position}.txt`;
  writeFileSync(chapterFile, segment.chapter);
  const clip = `${folder}/clips/${String(position).padStart(2, '0')}.mp4`;
  const filter = `scale=1728:1080:flags=lanczos,pad=1920:1080:96:0:color=0x07131f,drawbox=x=96:y=0:w=1728:h=36:color=0x07382f:t=fill,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:textfile=${chapterFile}:fontcolor=0xb4f8e6:fontsize=16:x=(w-text_w)/2:y=9,setsar=1`;
  const videoInput = shortenEvidenceWait
    ? `[0:v]split=2[head][tail];[head]trim=end=${length - 5},setpts=PTS-STARTPTS[first];[tail]trim=start=${recordedLength - 5},setpts=PTS-STARTPTS[last];[first][last]concat=n=2:v=1:a=0[cut];[cut]`
    : '[0:v]';
  // Opt-in for a timing-only re-edit of the same take; the default rebuilds
  // every clip. Never reuse a clip older than either of its media inputs.
  const reuse =
    process.env.REUSE_UNCHANGED_CLIPS === 'true' &&
    existsSync(clip) &&
    statSync(clip).mtimeMs >
      Math.max(statSync(raw).mtimeMs, statSync(voice).mtimeMs) &&
    Math.abs(duration(clip) - length) < 0.1;
  if (!reuse)
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-v',
        'error',
        '-ss',
        String(take.start),
        '-t',
        String(shortenEvidenceWait ? recordedLength : length),
        '-i',
        raw,
        '-i',
        voice,
        '-filter_complex',
        `${videoInput}${filter}[v];[1:a]adelay=350:all=1,apad,alimiter=limit=0.95[a]`,
        '-map',
        '[v]',
        '-map',
        '[a]',
        '-t',
        String(length),
        '-r',
        '30',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '19',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-ar',
        '48000',
        '-b:a',
        '192k',
        clip,
      ],
      { stdio: 'inherit' },
    );
  const encodedLength = duration(clip);
  edit.push({
    ...take,
    start: cursor,
    end: cursor + encodedLength,
    sourceStart: take.start,
    sourceEnd: take.end,
    shortenedProcessingWait: shortenEvidenceWait,
    voiceSeconds,
    caption: segment.caption,
    chapter: segment.chapter,
    narration: segment.narration,
  });
  cursor += encodedLength;
  console.log(`Edited ${position + 1}/${timings.length}: ${segment.chapter}`);
}
writeFileSync(
  `${folder}/clips/list.txt`,
  edit.map((_, i) => `file '${String(i).padStart(2, '0')}.mp4'`).join('\n'),
);
const chapters = edit.filter(
  (scene, i) =>
    i === 0 ||
    scene.chapter.split(' · ')[0] !== edit[i - 1].chapter.split(' · ')[0],
);
const metadata =
  ';FFMETADATA1\ntitle=QeemahFlow — Stakeholder walkthrough\ncomment=Illustrative company; American synthetic narration; simulated submission and watermarked specimen.\n' +
  chapters
    .map(
      (chapter, i) =>
        `[CHAPTER]\nTIMEBASE=1/1000\nSTART=${Math.round(chapter.start * 1000)}\nEND=${Math.round((chapters[i + 1]?.start ?? cursor) * 1000)}\ntitle=${chapter.chapter}\n`,
    )
    .join('');
writeFileSync(`${folder}/chapters.ffmeta`, metadata);
execFileSync(
  'ffmpeg',
  [
    '-y',
    '-v',
    'error',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    `${folder}/clips/list.txt`,
    '-i',
    `${folder}/chapters.ffmeta`,
    '-map_metadata',
    '1',
    '-map_chapters',
    '1',
    '-c:v',
    'copy',
    '-af',
    'loudnorm=I=-16:TP=-1.5:LRA=11',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    `${stem}.mp4`,
  ],
  { stdio: 'inherit' },
);
writeFileSync(
  `${stem}.srt`,
  edit
    .map(
      (scene, i) =>
        `${i + 1}\n${stamp(scene.start)} --> ${stamp(scene.end)}\n${scene.caption}\n`,
    )
    .join('\n'),
);
const subtitles = [];
for (const scene of edit) {
  const words = readFileSync(
    `${folder}/${String(scene.index).padStart(2, '0')}.words.jsonl`,
    'utf8',
  )
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
    .filter((word) => word.type === 'WordBoundary');
  for (let i = 0; i < words.length; i += 12) {
    const end = Math.min(i + 12, words.length);
    const startTime = scene.start + 0.35 + words[i].offset / 10000000;
    const endTime =
      scene.start +
      0.35 +
      (words[end - 1].offset + words[end - 1].duration) / 10000000;
    subtitles.push(
      `${subtitles.length + 1}\n${stamp(startTime)} --> ${stamp(endTime)}\n${words
        .slice(i, Math.min(i + 6, end))
        .map((w) => w.text)
        .join(' ')}\n${words
        .slice(i + 6, end)
        .map((w) => w.text)
        .join(' ')}\n`,
    );
  }
}
writeFileSync(`${stem}-narration.srt`, subtitles.join('\n'));
execFileSync(
  'ffmpeg',
  [
    '-y',
    '-v',
    'error',
    '-i',
    `${stem}.mp4`,
    '-i',
    `${stem}-narration.srt`,
    '-map',
    '0:v',
    '-map',
    '0:a',
    '-map',
    '1:0',
    '-map_metadata',
    '0',
    '-map_chapters',
    '0',
    '-c',
    'copy',
    '-c:s',
    'mov_text',
    '-metadata:s:s:0',
    'language=eng',
    '-metadata:s:s:0',
    'title=English narration',
    '-disposition:s:0',
    '0',
    '-movflags',
    '+faststart',
    `${folder}/captioned.mp4`,
  ],
  { stdio: 'inherit' },
);
renameSync(`${folder}/captioned.mp4`, `${stem}.mp4`);
writeFileSync(`${folder}/edit.json`, JSON.stringify(edit, null, 2));
writeFileSync(
  `${stem}-script.md`,
  '# QeemahFlow stakeholder presentation\n\nVoice: en-US-AvaNeural, American female synthetic narration. Expressive sentence prosody with modest scene-level pace and pitch variation. Not a human voice recording.\n\nThe company and CB workspace are illustrative. Official submission is simulated; the delivered PDF is visibly watermarked. AI output is generated by the local model and is not independently CB-qualified.\n\n## Chapters\n\n' +
    chapters
      .map((c) => `- ${stamp(c.start).slice(0, 8)} — ${c.chapter}`)
      .join('\n') +
    '\n\n## Spoken script\n\n' +
    edit
      .map((scene) => `### ${scene.chapter}\n\n${scene.narration}\n`)
      .join('\n'),
);
console.log(
  JSON.stringify({
    file: `${stem}.mp4`,
    seconds: cursor,
    chapters: chapters.length,
    scenes: edit.length,
  }),
);
