import esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';

const root = '/home/antigravity/v8-engine-x1';
const artifactPath =
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/7bbd6514-6024-4cc8-93f6-edbcc7771fe2/v8-engine-x1.html';

const result = await esbuild.build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  write: false,
  target: ['es2020'],
});

const jsBundle = result.outputFiles[0].text;
const cssText = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
const htmlTpl = fs.readFileSync(path.join(root, 'src/template.html'), 'utf8');

const finalHtml = htmlTpl
  .replace('/*__INLINE_CSS__*/', () => cssText)
  .replace('/*__INLINE_JS__*/', () => jsBundle);

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/index.html'), finalHtml, 'utf8');
fs.writeFileSync(artifactPath, finalHtml, 'utf8');

console.log(`Built dist/index.html & artifact (${(finalHtml.length / 1024).toFixed(1)} KB)`);
