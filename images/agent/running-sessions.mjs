// Reads the JSON of `taube sessions list --all --status running` on stdin and
// prints one line per run: the Taube session ID, a tab, and its dispatcher
// (empty when the record has none). Used by taube-bot-start (spec §10.2).
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const text = Buffer.concat(chunks).toString('utf8').trim();
const { sessions = [] } = text === '' ? {} : JSON.parse(text);
for (const { id, dispatcher } of sessions) {
  console.log(`${id}\t${typeof dispatcher === 'string' ? dispatcher : ''}`);
}
