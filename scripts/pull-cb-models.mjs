// Provision local weights only. Never sends case evidence to a registry.
const models = ['qwen3.5:4b', 'phi4-mini:3.8b'];
await Promise.all(models.map(async model => {
  const response = await fetch('http://127.0.0.1:11439/api/pull', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: true }), signal: AbortSignal.timeout(1800000),
  });
  if (!response.ok) throw new Error(`${model}: pull failed (${response.status})`);
  let pending = ''; const progress = new Map(); const decoder = new TextDecoder();
  for await (const chunk of response.body) {
    pending += decoder.decode(chunk, { stream: true });
    const lines = pending.split('\n'); pending = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const event = JSON.parse(line);
      if (event.error) throw new Error(`${model}: ${event.error}`);
      if (event.total) {
        const percent = Math.floor(100 * (event.completed || 0) / event.total / 20) * 20;
        if (percent > (progress.get(event.digest) ?? -1)) { progress.set(event.digest, percent); console.log(`${model}: ${event.status} ${percent}%`); }
      } else if (event.status === 'success') console.log(`${model}: installed`);
    }
  }
}));
