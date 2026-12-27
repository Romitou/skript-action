const core = require('@actions/core');
const axios = require('axios');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { createInterface } = require('readline');
const { pipeline } = require('stream/promises');
const { stripVTControlCharacters } = require('util');
const { stepStart, stepComplete, stepError } = require('./logger');

const PAPER_API = 'https://fill.papermc.io/v3/projects/paper';
const SKRIPT_API = 'https://api.github.com/repos/SkriptLang/Skript/releases/latest';
const ADDONS_API = 'https://api.skripttools.net/v4/addons';
const ADDONS_DOWNLOAD = 'https://skripttools.net/dl';

const basePath = path.join(__dirname, 'skript-action');
const tempPath = path.join(basePath, 'temp');
const runnerPath = path.join(basePath, 'runner');
const pluginsPath = path.join(runnerPath, 'plugins');
const scriptsPath = path.join(pluginsPath, 'Skript', 'scripts');

/**
 * Downloads a file into the temp folder, unless it is already there.
 * @returns {Promise<string>} Path of the downloaded file
 */
async function download(url, fileName) {
  const filePath = path.join(tempPath, fileName);
  if (fs.existsSync(filePath)) {
    stepComplete('Download skipped', `${fileName} was already downloaded`);
    return filePath;
  }
  const { data } = await axios.get(url, { responseType: 'stream' });
  // Only use the final name once complete, so that a partial file is never reused.
  await pipeline(data, fs.createWriteStream(`${filePath}.part`));
  fs.renameSync(`${filePath}.part`, filePath);
  stepComplete('Downloaded', fileName);
  return filePath;
}

function findScripts() {
  stepStart('Find scripts');
  const pattern = core.getInput('scripts') || '**/*.sk';
  const scripts = fs.globSync(pattern, {
    exclude: (file) => ['node_modules', 'skript-action'].includes(path.basename(file)),
  });
  if (!scripts.length) throw new Error(`No script matches "${pattern}"!`);
  stepComplete('Scripts found', scripts.join(', '));
  return scripts;
}

function setupEnvironment() {
  stepStart('Setup environment');
  // Plugins are copied again on each run, only downloads are kept.
  fs.rmSync(pluginsPath, { recursive: true, force: true });
  fs.mkdirSync(tempPath, { recursive: true });
  fs.mkdirSync(scriptsPath, { recursive: true });
  stepComplete('Environment created');
}

async function downloadSkript() {
  stepStart('Download latest Skript release');
  const { data: release } = await axios.get(SKRIPT_API);
  const jar = release.assets.find(({ name }) => name.endsWith('.jar'));
  if (!jar) throw new Error(`Skript ${release.tag_name} has no downloadable jar!`);
  return download(jar.browser_download_url, `Skript-${release.tag_name}.jar`);
}

async function downloadPaper() {
  stepStart('Download latest stable Paper build');
  const { data: project } = await axios.get(PAPER_API);
  // Versions are grouped by major version, from the newest to the oldest.
  const versions = Object.values(project.versions).flat().filter((version) => !version.includes('-'));
  for (const version of versions) {
    const { data: build } = await axios.get(`${PAPER_API}/versions/${version}/builds/latest`);
    if (build.channel === 'STABLE') {
      const { name, url } = build.downloads['server:default'];
      return download(url, name);
    }
  }
  throw new Error('Cannot find a stable Paper build!');
}

async function downloadAddons() {
  const names = core.getMultilineInput('addons');
  if (!names.length) return [];

  stepStart('Download addons');
  const { data: { data: available } } = await axios.get(ADDONS_API);
  const addonPaths = [];
  for (const name of names) {
    if (!available[name]) throw new Error(`Addon "${name}" does not exist on SkriptTools!`);
    const latestVersion = available[name][available[name].length - 1];
    addonPaths.push(await download(`${ADDONS_DOWNLOAD}/${encodeURIComponent(latestVersion)}`, latestVersion));
  }
  return addonPaths;
}

function setupRunner(plugins, scripts) {
  stepStart('Setup runner');
  plugins.forEach((plugin) => {
    fs.copyFileSync(plugin, path.join(pluginsPath, path.basename(plugin)));
  });
  stepComplete('Plugins copied');

  // Keep the folder structure, so that scripts sharing a name do not overwrite each other.
  scripts.forEach((script) => {
    const target = path.join(scriptsPath, path.relative(process.cwd(), path.resolve(script)));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(script, target);
  });
  stepComplete('Scripts copied');
}

/**
 * Starts the server, and stops it as soon as it is ready.
 * @returns {Promise<boolean>} Whether Skript loaded all the scripts without errors
 */
function startRunner(paperPath) {
  stepStart('Start runner');
  return new Promise((resolve, reject) => {
    const server = spawn('java', ['-Dcom.mojang.eula.agree=true', '-jar', paperPath, '--nogui'], {
      cwd: runnerPath,
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    let finished = false;
    let success = false;
    const failedPlugins = [];

    createInterface({ input: server.stdout }).on('line', (line) => {
      core.info(line);
      // Skript colors its messages, even when the output is not a terminal.
      const text = stripVTControlCharacters(line);
      if (text.includes('[Skript] All scripts loaded without errors.')) success = true;
      if (text.includes('[Skript] Finished loading.')) finished = true;
      const failedPlugin = text.match(/Error occurred while enabling (.+?) \(/);
      if (failedPlugin) failedPlugins.push(failedPlugin[1]);
      if (text.includes(']: Done (')) server.stdin.end('stop\n');
    });

    server.on('error', reject);
    server.on('close', (code) => {
      if (failedPlugins.length) reject(new Error(`Some plugins could not be enabled: ${failedPlugins.join(', ')}`));
      else if (finished) resolve(success);
      else reject(new Error(`The server stopped before Skript loaded the scripts (exit code ${code})!`));
    });
  });
}

async function run() {
  const scripts = findScripts();
  setupEnvironment();

  const skript = await downloadSkript();
  const paper = await downloadPaper();
  const addons = await downloadAddons();

  setupRunner([skript, ...addons], scripts);
  if (!await startRunner(paper)) throw new Error('Some scripts contain errors, see the logs above.');
  stepComplete('All scripts loaded without errors!');
}

run().catch((error) => stepError(error.message));
