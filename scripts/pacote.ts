// Gera o pacote de um cliente: a extensão apontada para o agente dele, um instalador e o LEIA-ME.
//   npm run pacote -- --cliente "Padaria São João" --agente "Atendente" --url https://<host>:10000/p/<perfil>
// Saída: dist/pacotes/hermes-whatsapp-<cliente>-<versão>.zip. Nenhuma chave vai no pacote.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { agentUrl, clientManifest, leiaMe, zipName } from "../src/ext/packaging";

const { values } = parseArgs({ options: { cliente: { type: "string" }, agente: { type: "string" }, url: { type: "string" } } });
if (!values.cliente || !values.agente || !values.url) {
  console.error('Uso: npm run pacote -- --cliente "Nome do cliente" --agente "Nome do agente" --url https://<host>:10000/p/<perfil>');
  process.exit(1);
}
const agent = agentUrl(values.url);

// 1. build com o agente do cliente como padrão
const build = spawnSync(process.execPath, ["build.mjs"], { stdio: "inherit", env: { ...process.env, HWA_URL: agent.url, HWA_AGENT: values.agente } });
if (build.status !== 0) process.exit(build.status ?? 1);

// 2. pasta do pacote: extensao/ (só alcança o Hermes do cliente), instalador e LEIA-ME
const manifest = JSON.parse(readFileSync("dist/ext/manifest.json", "utf8"));
const versao: string = manifest.version;
const stage = resolve("dist/pacotes/_stage");
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
cpSync("dist/ext", join(stage, "extensao"), { recursive: true });
writeFileSync(join(stage, "extensao/manifest.json"), JSON.stringify(clientManifest(manifest, agent.origin), null, 2));
const opts = join(stage, "extensao/options.html");
writeFileSync(opts, readFileSync(opts, "utf8").replace(/https:\/\/hermes\.tail9f4409\.ts\.net:10000\/p\/clipador/g, agent.url));
const BOM = "\uFEFF"; // PowerShell 5 e o Bloco de Notas leem os acentos certo
writeFileSync(join(stage, "LEIA-ME.txt"), BOM + leiaMe({ cliente: values.cliente, agente: values.agente, url: agent.url, versao }).replace(/\n/g, "\r\n"));
writeFileSync(join(stage, "instalar.ps1"), BOM + readFileSync("pacote/instalar.ps1", "utf8").replace(/\r?\n/g, "\r\n"));
writeFileSync(join(stage, "instalar.cmd"), readFileSync("pacote/instalar.cmd", "utf8").replace(/\r?\n/g, "\r\n"));

// 3. zip
const zip = resolve("dist/pacotes", zipName(values.cliente, versao));
rmSync(zip, { force: true });
const z = process.platform === "win32"
  ? spawnSync("powershell", ["-NoProfile", "-Command", `Compress-Archive -Path '${stage}\\*' -DestinationPath '${zip}' -Force`], { stdio: "inherit" })
  : spawnSync("zip", ["-qr", zip, "."], { cwd: stage, stdio: "inherit" });
if (z.status !== 0) process.exit(z.status ?? 1);
rmSync(stage, { recursive: true, force: true });

// o build normal (do Lucca) volta para dist/ext
spawnSync(process.execPath, ["build.mjs"], { stdio: "inherit", env: { ...process.env, HWA_URL: "", HWA_AGENT: "" } });
console.log(`\nPacote pronto: ${zip}\nAgente: ${values.agente} · ${agent.url} · versão ${versao}`);
console.log("Mande a chave do agente por outro canal (ela não vai no pacote).");
