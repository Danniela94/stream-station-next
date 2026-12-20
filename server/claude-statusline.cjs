// Optional Claude Code statusLine. Keep only quota numbers, never the input stream.
const fs = require('node:fs');
const path = require('node:path');
const output = path.join(__dirname, 'claude-usage.json');
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  if (input.length < 1024 * 1024) input += chunk;
});
process.stdin.on('end', () => {
  const tmp = output + '.' + process.pid;
  try {
    const limits = JSON.parse(input)?.rate_limits;
    const summary = { sampledAt: Date.now() };
    const labels = [];
    for (const [key, label] of [['five_hour','5h'],['seven_day','7d']]) {
      const value = limits?.[key];
      if (!Number.isFinite(value?.used_percentage)) continue;
      summary[key] = { used_percentage:value.used_percentage, resets_at:Number.isFinite(value.resets_at) ? value.resets_at : null };
      labels.push(label + ' ' + Math.round(value.used_percentage) + '%');
    }
    fs.writeFileSync(tmp, JSON.stringify(summary), { mode:0o600 });
    fs.renameSync(tmp, output);
    process.stdout.write(labels.join(' | '));
  } catch {
    try { fs.unlinkSync(tmp); } catch {}
  }
});
