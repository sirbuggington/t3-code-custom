// Find variables a patched module uses but nothing defines. T3's updates move
// code between functions, which leaves a patch naming a variable that is no
// longer there. The module still loads, then fails when that button is used.
// Run with --expose-internals: Node's own copy of the acorn parser does the reading.
const fs = require('node:fs');
const acorn = require('internal/deps/acorn/acorn/dist/acorn');

function unbound(code) {
  const tree = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' });
  const missing = new Set();
  const scope = (parent, fn) => ({ parent, fn, names: new Set() });
  const hoist = (s) => { while (!s.fn) s = s.parent; return s; };
  // Names a pattern declares.
  function bind(node, s) {
    if (!node) return;
    if (node.type === 'Identifier') s.names.add(node.name);
    else if (node.type === 'ObjectPattern') node.properties.forEach((p) => bind(p.value ?? p.argument, s));
    else if (node.type === 'ArrayPattern') node.elements.forEach((e) => bind(e, s));
    else if (node.type === 'AssignmentPattern') bind(node.left, s);
    else if (node.type === 'RestElement') bind(node.argument, s);
  }
  const children = (node) => Object.entries(node).flatMap(([key, value]) =>
    key === 'type' ? [] : Array.isArray(value) ? value.filter((v) => v?.type) : value?.type ? [value] : []);
  const isFn = (node) => /^(?:FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(node.type);
  const uses = [];
  function walk(node, s) {
    switch (node.type) {
      case 'Identifier': uses.push([node.name, s]); return;
      case 'MemberExpression': walk(node.object, s); if (node.computed) walk(node.property, s); return;
      case 'Property': case 'MethodDefinition': case 'PropertyDefinition':
        if (node.computed) walk(node.key, s);
        if (node.value) walk(node.value, s);
        return;
      case 'LabeledStatement': walk(node.body, s); return;
      case 'BreakStatement': case 'ContinueStatement': case 'MetaProperty': return;
      case 'ImportDeclaration': node.specifiers.forEach((x) => s.names.add(x.local.name)); return;
      case 'ExportNamedDeclaration':
        if (node.declaration) walk(node.declaration, s);
        else if (!node.source) node.specifiers.forEach((x) => uses.push([x.local.name, s]));
        return;
      case 'ExportAllDeclaration': return;
      case 'VariableDeclaration':
        for (const d of node.declarations) bind(d.id, node.kind === 'var' ? hoist(s) : s);
        break;
      case 'ClassDeclaration': if (node.id) s.names.add(node.id.name); break;
      case 'ClassExpression': s = scope(s, false); if (node.id) s.names.add(node.id.name); break;
      case 'CatchClause': s = scope(s, false); bind(node.param, s); break;
      case 'BlockStatement': case 'ForStatement': case 'ForInStatement': case 'ForOfStatement':
      case 'SwitchStatement': case 'StaticBlock': s = scope(s, node.type === 'StaticBlock'); break;
    }
    if (isFn(node)) {
      if (node.type === 'FunctionDeclaration' && node.id) s.names.add(node.id.name);
      s = scope(s, true);
      if (node.type !== 'ArrowFunctionExpression') s.names.add('arguments');
      if (node.type === 'FunctionExpression' && node.id) s.names.add(node.id.name);
      node.params.forEach((p) => bind(p, s));
    }
    children(node).forEach((child) => walk(child, s));
  }
  walk(tree, scope(null, true));
  // Look names up last, so a function may use what is declared after it.
  for (const [name, at] of uses) {
    let s = at;
    while (s && !s.names.has(name)) s = s.parent;
    if (!s) missing.add(name);
  }
  return missing;
}

const { pairs, allowed } = JSON.parse(fs.readFileSync(0, 'utf8'));
const known = new Set([...allowed, ...Object.getOwnPropertyNames(globalThis)]);
const found = new Set();
for (const { patched, stock } of pairs) {
  const before = unbound(stock);
  for (const name of unbound(patched)) if (!before.has(name) && !known.has(name)) found.add(name);
}
console.log(JSON.stringify([...found].sort()));
