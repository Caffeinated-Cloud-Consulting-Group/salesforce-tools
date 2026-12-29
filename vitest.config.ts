import { defineConfig } from 'vitest/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'));

export default defineConfig({
  define: {
    __SFC_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    {
      name: 'raw-css-as-string',
      enforce: 'pre',
      resolveId(source, importer) {
        if (source.startsWith('\0rawcss:')) return source;
        if (source.endsWith('.css') && importer && !importer.startsWith('\0rawcss:')) {
          const cleanImporter = importer.split('?')[0];
          return `\0rawcss:${resolve(cleanImporter, '..', source)}.js`;
        }
        return null;
      },
      load(id) {
        if (id.startsWith('\0rawcss:')) {
          const filePath = id.slice('\0rawcss:'.length, -3);
          return `export default ${JSON.stringify(readFileSync(filePath, 'utf8'))};`;
        }
        return null;
      },
    },
  ],
  test: {
    css: true,
    include: ['test/**/*.test.ts'],
    environment: 'jsdom',
  },
});
