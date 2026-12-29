import * as esbuild from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(root, 'dist');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

/** Minify imported .css files as string modules so style injection carries zero whitespace bloat. */
const inlineMinifiedCssPlugin = {
  name: 'inline-minified-css',
  setup(build) {
    build.onLoad({ filter: /\.css$/ }, async (args) => {
      const raw = readFileSync(args.path, 'utf8');
      const result = await esbuild.transform(raw, {
        loader: 'css',
        minify: true,
      });
      return {
        contents: `export default ${JSON.stringify(result.code.trim())};`,
        loader: 'js',
      };
    });
  },
};

const entries = [
  { key: 'id', entry: 'src/tools/id/index.ts', cssFiles: ['src/core/styles.css', 'src/tools/id/styles.css'] },
  { key: 'dates', entry: 'src/tools/dates/index.ts', cssFiles: ['src/core/styles.css', 'src/tools/dates/styles.css'] },
  { key: 'cron', entry: 'src/tools/cron/index.ts', cssFiles: ['src/core/styles.css', 'src/tools/cron/styles.css'] },
  {
    key: 'all',
    entry: 'src/all.ts',
    cssFiles: [
      'src/core/styles.css',
      'src/tools/id/styles.css',
      'src/tools/dates/styles.css',
      'src/tools/cron/styles.css',
    ],
  },
];

for (const item of entries) {
  const res = await esbuild.build({
    stdin: {
      contents: `import './${item.entry}';`,
      resolveDir: root,
      loader: 'ts',
    },
    outfile: resolve(distDir, `${item.key}.min.js`),
    bundle: true,
    minify: true,
    metafile: true,
    sourcemap: true,
    format: 'iife',
    target: 'es2019',
    charset: 'utf8',
    legalComments: 'none',
    define: {
      __SFC_VERSION__: JSON.stringify(pkg.version),
    },
    plugins: [inlineMinifiedCssPlugin],
  });
  if (process.argv.includes('--analyze')) {
    for (const [outName, outInfo] of Object.entries(res.metafile.outputs)) {
      if (outName.endsWith('.map')) continue;
      console.log(`\n=== ${outName} (${outInfo.bytes} B) ===`);
      for (const [inFile, inInfo] of Object.entries(outInfo.inputs).sort((a, b) => b[1].bytesInOutput - a[1].bytesInOutput)) {
        console.log(`  ${String(inInfo.bytesInOutput).padStart(6)} B  ${inFile}`);
      }
    }
  }

  const combinedCss = item.cssFiles
    .map((relPath) => readFileSync(resolve(root, relPath), 'utf8'))
    .join('\n');
  const minifiedCss = await esbuild.transform(combinedCss, {
    loader: 'css',
    minify: true,
  });
  writeFileSync(resolve(distDir, `${item.key}.css`), minifiedCss.code, 'utf8');
}

console.log(`Built C3G Salesforce Tools v${pkg.version} into dist/`);
