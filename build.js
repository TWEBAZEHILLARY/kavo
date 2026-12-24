// Compile storefront JSX → plain JS.
// One-time setup in the site folder:  npm i @babel/core @babel/preset-env @babel/preset-react
// Then after editing any .jsx file:   node build.js
const babel = require('@babel/core');
const fs = require('fs');
const files = ['lib/shared', 'lib/brand', 'lib/motion', 'lib/commerce', 'lib/receipt', 'screens/home-a', 'screens/start'];
for (const f of files) {
  const out = babel.transformFileSync(`${f}.jsx`, {
    babelrc: false, configFile: false, sourceType: 'script', compact: true, comments: false,
    presets: [['@babel/preset-env', { targets: '> 0.3%, last 3 versions, not dead', modules: false }], ['@babel/preset-react', { runtime: 'classic' }]],
  });
  fs.writeFileSync(`${f}.js`, `/* compiled from ${f.split('/').pop()}.jsx — edit the .jsx file, then run build.js */\n` + out.code);
  console.log(f, (out.code.length / 1024).toFixed(0) + 'KB');
}
