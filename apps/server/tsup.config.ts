import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: 'esm',
  target: 'node24',
  platform: 'node',
  clean: true,
  sourcemap: true,
  // Paket workspace dibundel; dependensi npm (termasuk modul native) tetap dari node_modules.
  noExternal: [/^@haichat\//],
});
