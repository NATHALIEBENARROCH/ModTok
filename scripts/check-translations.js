#!/usr/bin/env node
// Lists app text that has no French translation yet.
//   node scripts/check-translations.js          -> missing keys (exit 1 if any)
//   node scripts/check-translations.js --json   -> missing keys as a JSON object to fill in
// Text is found in t('...') and tn(n, '...', '...') calls under src/ and App.tsx.
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const files = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(tsx?|jsx?)$/.test(entry.name)) files.push(full);
  }
})(path.join(root, 'src'));
files.push(path.join(root, 'App.tsx'));

const keys = new Map();
for (const file of files) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const name = node.expression.text;
      const args = name === 't' ? node.arguments.slice(0, 1) : name === 'tn' ? node.arguments.slice(1, 3) : [];
      for (const arg of args) {
        if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) {
          if (!keys.has(arg.text)) keys.set(arg.text, path.relative(root, file));
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

// fr.ts is plain TypeScript; read its keys without compiling the app.
const frSource = ts.createSourceFile('fr.ts', fs.readFileSync(path.join(root, 'src/i18n/fr.ts'), 'utf8'), ts.ScriptTarget.Latest, true);
const fr = new Map();
frSource.forEachChild(function visit(node) {
  if (ts.isPropertyAssignment(node)) {
    const key = ts.isStringLiteral(node.name) || ts.isIdentifier(node.name) ? node.name.text : null;
    if (key !== null && ts.isStringLiteral(node.initializer)) fr.set(key, node.initializer.text);
  }
  ts.forEachChild(node, visit);
});

const missing = [...keys.keys()].filter((key) => key.trim() && !fr.has(key));
const badPlaceholders = [...fr.entries()].filter(([key, value]) => {
  const a = (key.match(/\{\w+\}/g) ?? []).sort().join();
  const b = (value.match(/\{\w+\}/g) ?? []).sort().join();
  return a !== b;
});

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(Object.fromEntries(missing.map((key) => [key, ''])), null, 2));
} else {
  console.log(`${keys.size} texts in the app, ${fr.size} French translations, ${missing.length} missing.`);
  for (const key of missing) console.log(`  missing: ${JSON.stringify(key)}  (${keys.get(key)})`);
  for (const [key] of badPlaceholders) console.log(`  placeholders differ: ${JSON.stringify(key)}`);
}
process.exit(missing.length || badPlaceholders.length ? 1 : 0);
