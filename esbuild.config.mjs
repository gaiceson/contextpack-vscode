import esbuild from "esbuild";
import process from "node:process";

const banner = `/*
ContextPack — AI Code Context & Token Bundler
Built from the TypeScript source in src/ with esbuild. No minification or obfuscation.
No telemetry. Network access: api.gumroad.com (license verification only).
License: MIT (see LICENSE)
*/`;

const watch = process.argv.includes("--watch");

const options = {
  entryPoints: ["src/extension.ts"],
  bundle: true,
  external: ["vscode"],
  format: "cjs",
  platform: "node",
  target: "node18",
  logLevel: "info",
  sourcemap: watch ? "inline" : false,
  minify: false,
  treeShaking: true,
  legalComments: "inline",
  banner: { js: banner },
  outfile: "dist/extension.js"
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
} else {
  await esbuild.build(options);
}
