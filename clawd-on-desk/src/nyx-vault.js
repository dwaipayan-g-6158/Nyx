'use strict';

function memoryCodec(safeStorage, action, input, limit = 128000) {
  if (!safeStorage.isEncryptionAvailable() || safeStorage.getSelectedStorageBackend?.() === 'basic_text') throw new Error('Secure storage unavailable');
  if (typeof input !== 'string' || input.length > limit) throw new Error('Invalid memory');
  const prefix = 'nyx-memory-v2:';
  if (action === 'seal') return safeStorage.encryptString(prefix + input).toString('base64');
  if (action !== 'open') throw new Error('Unknown operation');
  const value = safeStorage.decryptString(Buffer.from(input, 'base64'));
  if (!value.startsWith(prefix)) throw new Error('Not Nyx memory');
  return value.slice(prefix.length);
}
module.exports = { memoryCodec };

// On a fresh profile Chromium's safeStorage key may not reach disk before
// process exit. Protect new Windows entries directly with the user's DPAPI key.
function windowsProtection() {
  const koffi = require('koffi');
  const blob = koffi.struct({ size: 'uint32_t', bytes: 'void *' });
  const crypt = koffi.load('crypt32.dll');
  const signature = [koffi.pointer(blob), 'void *', 'void *', 'void *', 'void *', 'uint32_t', koffi.out(koffi.pointer(blob))];
  const protect = crypt.func('__stdcall', 'CryptProtectData', 'int', signature);
  const unprotect = crypt.func('__stdcall', 'CryptUnprotectData', 'int', signature);
  const free = koffi.load('kernel32.dll').func('void * __stdcall LocalFree(void *)');
  function transform(fn, bytes) {
    const out = {};
    if (!fn({ size: bytes.length, bytes }, null, null, null, null, 1, out)) throw Error('Windows memory protection failed');
    try { return Buffer.from(koffi.decode(out.bytes, 'uint8_t', out.size)); }
    finally { free(out.bytes); }
  }
  return {
    isEncryptionAvailable: () => true,
    encryptString: text => transform(protect, Buffer.from(text)),
    decryptString: bytes => transform(unprotect, bytes).toString('utf8'),
  };
}

function createVault(dir, safeStorage, windows = process.platform === 'win32', { file: name = 'nyx-memory.dat', prefix = 'encrypted:v2:', limit = 128000 } = {}) {
  const fs = require('node:fs');
  const file = require('node:path').join(dir, name);
  let protection;
  function codec(action, value) {
    if (!windows || (action === 'open' && !value.startsWith('win:'))) return memoryCodec(safeStorage, action, value, limit);
    protection ??= windowsProtection();
    return action === 'seal' ? 'win:' + memoryCodec(protection, action, value, limit)
      : memoryCodec(protection, action, value.slice(4), limit);
  }
  return (action, value) => {
    if (action === 'load') {
      try { return fs.readFileSync(file, 'utf8'); }
      catch (err) { if (err.code === 'ENOENT') return false; throw err; }
    }
    if (action !== 'commit') return codec(action, value);
    if (!value.startsWith(prefix)) throw Error('Encrypted memory required');
    codec('open', value.slice(prefix.length));
    const tmp = file + '.tmp';
    try {
      fs.writeFileSync(tmp, value, { mode: 0o600, flush: true });
      fs.renameSync(tmp, file);
    } finally { fs.rmSync(tmp, { force: true }); }
    return true;
  };
}
module.exports.createVault = createVault;
