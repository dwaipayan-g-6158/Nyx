const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { createMemory } = require('../src/nyx-memory');
const { createSpeech } = require('../src/nyx-speech');
const testCodec = (action, value) => action === "seal" ? Buffer.from(value).toString("base64") : Buffer.from(value, "base64").toString();

function store() {
  const data = new Map();
  return { getItem: k => data.get(k), setItem: (k,v) => data.set(k,v), removeItem: k => data.delete(k) };
}
test('notes survive restart, support editing and deletion, and cap size', () => {
  const storage = store();
  const a = createMemory(storage, testCodec);
  assert.equal(a.edit(0, 'My name is Sam'), true);
  assert.equal(a.edit(1, 'x'.repeat(201)), false);
  const b = createMemory(storage, testCodec);
  assert.match(b.prompt(), /Sam/);
  b.edit(0, 'My name is Alex');
  assert.match(a.prompt(), /Alex/);
  b.remove(0);
  assert.equal(a.prompt(), '');
});
test('conversation recall is optional, bounded and erasable', () => {
  const storage = store();
  const a = createMemory(storage, testCodec);
  a.record('private','reply');
  assert.deepEqual(a.read().recent, []);
  a.recall(true);
  for (let i=0; i<7; i++) a.record(String(i), 'reply');
  const b = createMemory(storage, testCodec);
  assert.equal(b.read().recent.length, 12);
  assert.equal(b.read().recent[0].content, '1');
  b.recall(false);
  assert.deepEqual(a.read().recent, []);
  b.edit(0,'a'); b.clear();
  assert.deepEqual(a.read().notes, []);
});
test('Windows speech takes user text via stdin and cancels when interrupted', async () => {
  const children = [];
  const voice = createSpeech((_, args) => {
    const child = new EventEmitter();
    child.args = args;
    child.stdin = new PassThrough(); child.stdout = new PassThrough(); child.stderr = new PassThrough();
    child.kill = () => setImmediate(() => child.emit('close', null));
    children.push(child);
    return child;
  });
  const first = voice.speak({ text:'a private message', rate:99 });
  assert.ok(!children[0].args.join(' ').includes('a private message'));
  assert.equal(JSON.parse(children[0].stdin.read()).rate, 5);
  const second = voice.speak({ text:'Hello' });
  children[1].emit('close', 0);
  assert.equal(await first, false);
  assert.equal(await second, true);
});

test('reminders survive restart, can be cancelled and fire only once', t => {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'nyx-reminders-'));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const file = path.join(dir, 'tasks.json');
  const { reminders } = require('../src/nyx-tools');
  const calls = [];
  const a = reminders(file, text => calls.push(text));
  const when = Date.now()+60000;
  assert.throws(() => a.update({ text: 'old', when:0 }));
  const [item] = a.update({ text: 'cancel', when });
  a.update({ text: 'keep', when });
  a.update({ cancel: item.id });
  const b = reminders(file, text => calls.push(text));
  b.tick(when-1);
  assert.deepEqual(calls, []);
  b.tick(when); b.tick(when+1);
  assert.deepEqual(calls, ['keep']);
  assert.deepEqual(reminders(file, () => {}).update(), []);
});

test('speech starts at a sentence boundary, skips code and flushes once', () => {
  const { sentenceStream } = require('../src/nyx-sentences');
  const heard = [];
  const feed = sentenceStream(s => heard.push(s));
  feed('Pi is 3.');
  assert.deepEqual(heard, []);
  feed('14. More');
  assert.deepEqual(heard, ['Pi is 3.14.']);
  feed(' details! ```js\nignored. ');
  feed('``` End', true);
  assert.deepEqual(heard, ['Pi is 3.14.', 'More details!', 'Code block.', 'End']);
});

test('legacy data migrates atomically and remains protected after restart', () => {
  const {memoryCodec} = require('../src/nyx-vault');
  const fake = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from(s), decryptString: b => b.toString() };
  const codec = (a, s) => memoryCodec(fake, a, s);
  const data = store();
  const legacy = JSON.stringify({ notes: ['Blue Mango'], recent: [{ role: 'user', content: 'hello' }], recall: true });
  const key = 'nyx.memory.v1';
  data.setItem(key, legacy);
  for (const broken of [() => null, () => 'wrong', () => { throw Error(); }]) {
    const failed = createMemory(data, broken);
    assert.equal(failed.edit(0, 'replacement'), false);
    assert.equal(data.getItem(key), legacy);
  }
  const full = createMemory({...data, setItem() { throw Error('quota'); }}, codec);
  assert.deepEqual(full.read().notes, []);
  assert.equal(data.getItem(key), legacy);
  assert.deepEqual(createMemory(data, codec).read(), JSON.parse(legacy));
  assert.doesNotMatch(data.getItem(key), /Blue Mango|hello/);
  const restart = createMemory(data, codec);
  assert.match(restart.prompt(), /Blue Mango/);
  restart.remove(0);
  assert.equal(createMemory(data, codec).prompt(), '');
  restart.clear();
  assert.equal(data.getItem(key), undefined);
});

test('durable vault survives interrupted migration, stale browser state, and 500 turns', t => {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'nyx-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const {createVault, memoryCodec} = require('../src/nyx-vault');
  const fake = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from(s), decryptString: b => b.toString() };
  const storage = store();
  const open = () => createMemory(storage, createVault(dir, fake, false), true);
  const key = 'nyx.memory.v1';
  const old = 'encrypted:v2:' + memoryCodec(fake, 'seal', JSON.stringify({notes:['Blue Mango'], recent:[], recall:true}));
  storage.setItem(key, old);
  const tmp = path.join(dir, 'nyx-memory.dat.tmp');
  fs.mkdirSync(tmp);
  assert.equal(open().edit(0, 'wrong'), false);
  assert.equal(storage.getItem(key), old);
  fs.rmdirSync(tmp);
  const live = open();
  assert.match(live.prompt(), /Blue Mango/);
  assert.equal(storage.getItem(key), undefined);
  for (let i=0; i<500; i++) live.record(String(i), 'x'.repeat(710));
  const recent = open().read().recent;
  assert.equal(recent.length, 12);
  assert.equal(recent[0].content, '494');
  assert.equal(recent.at(-1).content.length, 700);
  fs.writeFileSync(tmp, 'partial');
  assert.match(open().prompt(), /Blue Mango/);
  assert.equal(open().clear(), true);
  storage.setItem(key, old);
  assert.deepEqual(open().read(), {notes:[], recent:[], recall:false});
  assert.equal(storage.getItem(key), undefined);
  fs.writeFileSync(path.join(dir, 'nyx-memory.dat'), 'broken');
  storage.setItem(key, old);
  assert.equal(open().edit(0, 'wrong'), false);
  assert.equal(storage.getItem(key), old);
});

test('spoken turns preserve the opening words and omit emoji across arbitrary stream splits', () => {
  const { sentenceStream } = require('../src/nyx-sentences');
  const text = '😁 Good morning, Giri! 👋🏽 First three words. 👨‍👩‍👧‍👦 Local AI costs 0.25. 🇮🇳 1️⃣ नमस्ते!';
  for (let n = 1; n <= 10; n++) {
    const heard = [];
    const feed = sentenceStream(s => heard.push(s));
    for (let i = 0; i < text.length; i += n) feed(text.slice(i, i+n));
    feed('', true);
    assert.deepEqual(heard, ['Good morning, Giri!', 'First three words.', 'Local AI costs 0.25.', 'नमस्ते!']);
  }
  sentenceStream(() => assert.fail('emoji-only reply'))('😁👋🏽', true);
});
