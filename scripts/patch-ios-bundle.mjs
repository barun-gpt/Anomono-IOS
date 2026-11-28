#!/usr/bin/env node
/**
 * Make a prebuilt Expo iOS project self-contained.
 *
 * `expo prebuild` generates a project whose "Bundle React Native code and
 * images" build phase always runs Metro, and `expo export:embed` only drops an
 * orphan `main.jsbundle` file next to `AppDelegate.swift`. On a machine without
 * the JS toolchain (or in CI), that means the built .ipa launches to a red
 * screen. This script:
 *
 *   1. bundles the JS for Release into `ios/<App>/main.jsbundle`,
 *   2. adds it to the Xcode target's resources,
 *   3. deletes the Metro build phase, so nothing tries to reach a dev server.
 *
 * Usage: node scripts/patch-ios-bundle.mjs [--bundle]   (run after `expo prebuild`)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const appJson = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
const appName = appJson.expo?.name ?? 'Anomono';
const iosDir = path.join(root, 'ios');
if (!fs.existsSync(iosDir)) {
  console.error('No ios/ directory — run `npx expo prebuild --platform ios` first.');
  process.exit(1);
}
const projectDir = path.join(iosDir, appName);
const pbxprojPath = path.join(iosDir, `${appName}.xcodeproj`, 'project.pbxproj');
if (!fs.existsSync(pbxprojPath)) {
  console.error(`Cannot find ${pbxprojPath}`);
  process.exit(1);
}

if (process.argv.includes('--bundle') || process.env.BUNDLE_JS === '1') {
  console.log('Bundling JS with Metro…');
  execFileSync(
    'npx',
    [
      'expo',
      'export:embed',
      '--platform',
      'ios',
      '--dev',
      'false',
      '--entry-file',
      'node_modules/expo/AppEntry.js',
      '--bundle-output',
      path.join(projectDir, 'main.jsbundle'),
      '--assets-dest',
      projectDir,
    ],
    { stdio: 'inherit' },
  );
}

const jsBundle = path.join(projectDir, 'main.jsbundle');
if (!fs.existsSync(jsBundle)) {
  console.error('ios/<App>/main.jsbundle missing — run with --bundle');
  process.exit(1);
}

let pbx = fs.readFileSync(pbxprojPath, 'utf8');

/** Idempotent: bail out if a previous run already patched the project. */
if (pbx.includes('main.jsbundle in Resources')) {
  console.log('Project already embeds main.jsbundle — nothing to do.');
  process.exit(0);
}

/** 1. Drop the Metro "Bundle React Native code and images" shell script phase. */
const phaseBlock = pbx.match(
  /\t\t[0-9A-F]{24} \/\* Bundle React Native code and images \*\/ = \{\n\t\t\tisa = PBXShellScriptBuildPhase;[\s\S]*?\n\t\t\};\n/,
);
if (phaseBlock) {
  const phaseId = phaseBlock[0].match(/^\t\t([0-9A-F]{24})/)?.[1];
  pbx = pbx.replace(phaseBlock[0], '');
  if (phaseId) {
    pbx = pbx.replace(new RegExp(`\\t\\t\\t\\t${phaseId} /\\* Bundle React Native code and images \\*/,\\n`, 'g'), '');
  }
}

/** 2. Add the file reference, the build file and a Resources entry. */
const fileRefId = 'AA0000000000000000000001';
const buildFileId = 'AA0000000000000000000002';
const resourcesPhase = pbx.match(/\t\t[0-9A-F]{24} \/\* Resources \*\/ = \{\n\t\t\tisa = PBXResourcesBuildPhase;[\s\S]*?\n\t\t\tfiles = \(\n([\s\S]*?)\n\t\t\t\);/);
if (!resourcesPhase) {
  console.error('Cannot find the target Resources build phase.');
  process.exit(1);
}
pbx = pbx.replace(
  '\t\t\tfiles = (\n' + resourcesPhase[1] + '\n\t\t\t);',
  '\t\t\tfiles = (\n' + resourcesPhase[1] + `\n\t\t\t\t${buildFileId} /* main.jsbundle in Resources */,` + '\n\t\t\t);',
);
pbx = pbx.replace(
  '/* End PBXResourcesBuildPhase section */',
  [
    `${buildFileId} /* main.jsbundle in Resources */ = {isa = PBXBuildFile; fileRef = ${fileRefId} /* main.jsbundle */; };`,
    '/* End PBXResourcesBuildPhase section */',
  ].join('\n'),
);

/** fileRef must live in the group that owns AppDelegate.swift so paths resolve. */
const appDelegateRef = pbx.match(/[0-9A-F]{24} \/\* AppDelegate\.swift \*\/ = \{isa = PBXFileReference;[^\n]*\n/);
if (!appDelegateRef) {
  console.error('Cannot find AppDelegate.swift file reference.');
  process.exit(1);
}
pbx = pbx.replace(
  appDelegateRef[0],
  appDelegateRef[0] + `${fileRefId} /* main.jsbundle */ = {isa = PBXFileReference; lastKnownFileType = file; path = main.jsbundle; sourceTree = "<group>"; };\n`,
);

/** Add the child to the same group as AppDelegate.swift. */
const groupBlock = pbx.match(
  /([0-9A-F]{24}) \/\* [A-Za-z0-9_]+ \*\/ = \{\n\t\t\tisa = PBXGroup;[\s\S]*?children = \(\n([\s\S]*?)\n\t\t\t\);/g,
);
let patchedGroup = false;
for (const block of groupBlock ?? []) {
  if (!block.includes('AppDelegate.swift')) continue;
  const match = block.match(/([0-9A-F]{24}) \/\* [A-Za-z0-9_]+ \*\/ = \{[\s\S]*?children = \(\n([\s\S]*?)\n\t\t\t\);/);
  if (!match) continue;
  const moved = block.replace(
    /children = \(\n([\s\S]*?)\n\t\t\t\);/,
    (_, inner) => `children = (\n${inner}\n\t\t\t\t${fileRefId} /* main.jsbundle */,\n\t\t\t);`,
  );
  pbx = pbx.replace(block, moved);
  patchedGroup = true;
  break;
}
if (!patchedGroup) {
  console.warn('Could not attach main.jsbundle to the group tree; the file may not be packaged.');
}

fs.writeFileSync(pbxprojPath, pbx);
console.log('Patched Xcode project: main.jsbundle is a resource, Metro phase removed.');
