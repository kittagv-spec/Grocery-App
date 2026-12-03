#!/usr/bin/env node
/**
 * Android build helper.
 *
 * Removes the two machine-specific steps that used to be needed by hand:
 *   - a JDK 21+ is located automatically (Capacitor 8 compiles with Java 21),
 *     so no `-Dorg.gradle.java.home=...` on the command line;
 *   - `cap sync` runs under Node when it is new enough, or under Bun when the
 *     installed Node is older than Capacitor 8 requires.
 *
 *   npm run android:sync   fresh web build + copy into the Android project
 *   npm run android:build  compile the APK from what is already copied in
 *   npm run android:apk    all of it: web build, sync, APK
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ANDROID_DIR = path.join(ROOT, 'android');
const CAP_CLI = path.join(ROOT, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor');
const VITE_BIN = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const IS_WINDOWS = process.platform === 'win32';
const JAVA_EXE = IS_WINDOWS ? 'java.exe' : 'java';
const MIN_JAVA = 21;

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${path.basename(command)} ${args.join(' ')} failed (exit ${result.status})`);
  }
}

function output(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  return `${result.stdout ?? ''}${result.stderr ?? ''}`;
}

function javaMajor(javaExe) {
  const match = output(javaExe, ['-version']).match(/version "(\d+)(?:\.(\d+))?/);
  if (!match) return 0;
  const major = Number(match[1]);
  return major === 1 ? Number(match[2] ?? 0) : major; // 1.8.0 style
}

function* jdkCandidates() {
  if (process.env.JAVA_HOME) yield process.env.JAVA_HOME;

  // Whatever `java` on PATH resolves to, even when JAVA_HOME disagrees with it.
  const fromPath = output('java', ['-XshowSettings:properties', '-version']).match(/java\.home = (.+)/);
  if (fromPath) yield fromPath[1].trim();

  const knownHomes = IS_WINDOWS
    ? ['C:/Program Files/Android/Android Studio/jbr']
    : process.platform === 'darwin'
      ? ['/Applications/Android Studio.app/Contents/jbr/Contents/Home']
      : ['/usr/lib/jvm/java-21-openjdk-amd64'];

  yield* knownHomes;

  const searchDirs = IS_WINDOWS
    ? [
        'C:/Program Files/Java',
        'C:/Program Files/Eclipse Adoptium',
        'C:/Program Files/Microsoft',
        'C:/Program Files/Amazon Corretto',
        'C:/Program Files/Zulu',
      ]
    : process.platform === 'darwin'
      ? ['/Library/Java/JavaVirtualMachines']
      : ['/usr/lib/jvm'];

  for (const dir of searchDirs) {
    if (!existsSync(dir)) continue;
    let entries = [];
    try {
      entries = readdirSync(dir);
    } catch {
      continue;
    }
    for (const entry of entries) {
      const home = path.join(dir, entry);
      try {
        if (!statSync(home).isDirectory()) continue;
      } catch {
        continue;
      }
      yield process.platform === 'darwin' ? path.join(home, 'Contents', 'Home') : home;
    }
  }
}

function findJdk() {
  const seen = new Set();
  const candidates = [];
  for (const home of jdkCandidates()) {
    const java = path.join(home, 'bin', JAVA_EXE);
    if (seen.has(java) || !existsSync(java)) continue;
    seen.add(java);
    const major = javaMajor(java);
    if (major >= MIN_JAVA) return { home, java, major };
    if (major) candidates.push(`${home} (Java ${major})`);
  }

  throw new Error(
    `No JDK ${MIN_JAVA}+ found. Capacitor 8 compiles with Java ${MIN_JAVA}.\n` +
      (candidates.length ? `Checked: ${candidates.join(', ')}\n` : '') +
      'Install a JDK 21 (Android Studio bundles one) or point JAVA_HOME at it.',
  );
}

function webBuild() {
  if (!existsSync(VITE_BIN)) throw new Error(`Vite not installed at ${VITE_BIN}. Run npm install first.`);
  console.log('\n[android] building web assets');
  run(process.execPath, [VITE_BIN, 'build'], { cwd: ROOT });
}

// Capacitor 8's CLI refuses to start on Node < 22; Bun satisfies its engines check.
function capacitorRuntime() {
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  if (nodeMajor >= 22) return { command: process.execPath, label: `node ${process.versions.node}` };

  const bun = process.env.FREEBUFF_BUN || 'bun';
  if (spawnSync(bun, ['--version'], { stdio: 'ignore' }).status === 0) {
    return { command: bun, label: `bun (node ${process.versions.node} is below Capacitor's Node 22 requirement)` };
  }

  throw new Error(
    `The Capacitor CLI needs Node 22+ and this is Node ${process.versions.node}, with no Bun available.\n` +
      'Install Node 22+ (or Bun) and try again.',
  );
}

function sync() {
  if (!existsSync(CAP_CLI)) throw new Error(`Capacitor CLI not installed at ${CAP_CLI}. Run npm install first.`);
  const runtime = capacitorRuntime();
  console.log(`\n[android] syncing web assets via ${runtime.label}`);
  run(runtime.command, [CAP_CLI, 'sync', 'android'], { cwd: ROOT });
}

function assemble() {
  const { java, home, major } = findJdk();
  console.log(`\n[android] building APK with Java ${major} from ${home}`);
  run(
    java,
    [
      '-cp',
      path.join('gradle', 'wrapper', 'gradle-wrapper.jar'),
      'org.gradle.wrapper.GradleWrapperMain',
      `-Dorg.gradle.java.home=${home.replace(/\\/g, '/')}`,
      'assembleDebug',
    ],
    { cwd: ANDROID_DIR, env: { ...process.env, JAVA_HOME: home } },
  );

  const apk = path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
  if (!existsSync(apk)) throw new Error(`Build finished but no APK at ${apk}`);
  const { size } = statSync(apk);
  console.log(`\n[android] APK ready: ${apk} (${(size / 1024 / 1024).toFixed(1)} MB)`);
}

const task = process.argv[2] ?? 'apk';
try {
  if (task === 'sync') {
    webBuild();
    sync();
  } else if (task === 'build') {
    assemble();
  } else if (task === 'apk') {
    webBuild();
    sync();
    assemble();
  } else {
    throw new Error(`Unknown task "${task}". Use sync, build or apk.`);
  }
} catch (error) {
  console.error(`\n[android] ${error.message}`);
  process.exit(1);
}
