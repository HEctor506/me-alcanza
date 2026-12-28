// Vitest falla en Windows si la terminal abre la carpeta como "c:\" en minúscula (así lo hace VS Code).
import { spawnSync } from "node:child_process";
const cwd = process.cwd().replace(/^[a-z]:/, (letra) => letra.toUpperCase());
const r = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", ...process.argv.slice(2)], { cwd, stdio: "inherit" });
process.exit(r.status ?? 1);
