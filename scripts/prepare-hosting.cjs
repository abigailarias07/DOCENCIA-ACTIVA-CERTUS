const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = fs.realpathSync(path.join(__dirname, ".."));
const output = path.join(root, "hosting-public");
const publicPaths = /^(?:index\.html|administrador\/[\w-]+\.html|CSS\/[\w.-]+\.css|JS\/[\w.-]+\.js|img\/[\w-]+\.png|docente\/(?:[\w-]+\.html|css\/[\w-]+\.css|js\/[\w-]+\.js|recursos\/[\w-]+\/[\w-]+\.png))$/;
const trackedFiles = execFileSync("git", ["ls-files", "-z"], {
  cwd: root,
  encoding: "utf8"
}).split("\0");
const files = trackedFiles.filter((file) => publicPaths.test(file));

for (const file of files) {
  const source = path.join(root, file);
  if (fs.realpathSync(source) !== source || !fs.lstatSync(source).isFile()) {
    throw new Error(`Archivo de Hosting inválido: ${file}`);
  }
}

if (fs.existsSync(output)) {
  if (fs.realpathSync(output) !== output || !fs.lstatSync(output).isDirectory()) {
    throw new Error("El directorio de Hosting no es un directorio local del proyecto.");
  }
  fs.rmSync(output, { recursive: true });
}

for (const file of files) {
  const destination = path.join(output, file);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(path.join(root, file), destination);
}

console.log(`${files.length} archivos preparados en hosting-public.`);
