#!/usr/bin/env node
// Lists app text that has no French, Italian or Spanish translation yet.
//   node scripts/check-translations.js             -> missing keys (exit 1 if any)
//   node scripts/check-translations.js --json      -> missing keys per language, as JSON to fill in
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

// The language files are plain TypeScript; read their keys without compiling the app.
function readTranslations(file) {
  const source = ts.createSourceFile(file, fs.readFileSync(path.join(root, 'src/i18n', file), 'utf8'), ts.ScriptTarget.Latest, true);
  const texts = new Map();
  source.forEachChild(function visit(node) {
    if (ts.isPropertyAssignment(node)) {
      const key = ts.isStringLiteral(node.name) || ts.isIdentifier(node.name) ? node.name.text : null;
      if (key !== null && ts.isStringLiteral(node.initializer)) texts.set(key, node.initializer.text);
    }
    ts.forEachChild(node, visit);
  });
  return texts;
}

const placeholders = (text) => (text.match(/\{\w+\}/g) ?? []).sort().join();
const languages = [['French', 'fr.ts'], ['Italian', 'it.ts'], ['Spanish', 'es.ts']].map(([name, file]) => ({ name, file, texts: readTranslations(file) }));

// Text reached through a variable, such as t(category), can't be found in the code.
// A key that one language has and another lacks shows it is missing there.
for (const { file, texts } of languages) {
  for (const key of texts.keys()) if (!keys.has(key)) keys.set(key, `src/i18n/${file}`);
}

let failed = false;
const toFill = {};
for (const { name, file, texts } of languages) {
  const missing = [...keys.keys()].filter((key) => key.trim() && !texts.get(key));
  const badPlaceholders = [...texts].filter(([key, value]) => placeholders(key) !== placeholders(value));
  if (missing.length || badPlaceholders.length) failed = true;
  if (missing.length) toFill[file] = Object.fromEntries(missing.map((key) => [key, '']));
  if (process.argv.includes('--json')) continue;
  console.log(`${name}: ${keys.size} texts in the app, ${texts.size} translations, ${missing.length} missing.`);
  for (const key of missing) console.log(`  missing: ${JSON.stringify(key)}  (${keys.get(key)})`);
  for (const [key] of badPlaceholders) console.log(`  placeholders differ: ${JSON.stringify(key)}`);
}
if (process.argv.includes('--json')) console.log(JSON.stringify(toFill, null, 2));
process.exit(failed ? 1 : 0);
