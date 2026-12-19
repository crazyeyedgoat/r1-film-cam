// Copies the shared CB._audio core block from sfx.js into music.js (keeps the two copies identical).
// usage: node tools/sync-core.js [music-template]   (template must contain /*@@CORE@@*/ or an existing core block)
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..');
const sfx = fs.readFileSync(path.join(dir, 'sfx.js'), 'utf8');
const re = /  \/\* ===== CB\._audio: shared[\s\S]*?===== end shared core ===== \*\//;
const core = sfx.match(re)[0];
const src = process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8') : fs.readFileSync(path.join(dir, 'music.js'), 'utf8');
const out = src.includes('/*@@CORE@@*/') ? src.replace('  /*@@CORE@@*/', () => core) : src.replace(re, () => core);
fs.writeFileSync(path.join(dir, 'music.js'), out);
console.log('core synced', core.length, 'chars');
