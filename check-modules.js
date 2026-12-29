// Parse and link the generated modules without executing the application.
const fs = require('node:fs');
const vm = require('node:vm');
const { files, entries } = JSON.parse(fs.readFileSync(0, 'utf8'));
const known = new Set(files);
const modules = new Map();
function resolve(spec, parent) {
  const url = new URL(spec, parent?.identifier || 'file:///');
  const name = url.pathname.slice(1);
  if (url.protocol !== 'file:' || url.host || !known.has(name)) throw Error('Missing local import');
  if (!modules.has(name)) {
    const source = fs.readFileSync(name, 'utf8');
    modules.set(name, new vm.SourceTextModule(source, { identifier: 'file:///' + name }));
  }
  return modules.get(name);
}
(async () => {
  for (const file of entries) {
    const mod = resolve('/' + file);
    if (mod.status === 'unlinked') await mod.link(resolve);
  }
})().catch(() => { process.exitCode = 1; });
