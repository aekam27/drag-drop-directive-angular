// Install the release tarball outside the workspace, without path aliases.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const target = process.argv[2];
if (!['20', '21', '22', 'ts7'].includes(target)) {
    throw new Error('Choose Angular 20, 21, 22, or ts7 for the declaration-only check.');
}
const typesOnly = target === 'ts7';
const angular = typesOnly ? '22' : target;
const typescript = typesOnly ? '7.0.2' : angular === '22' ? '6.0.3' : '5.9.3';
const { name, version } = JSON.parse(readFileSync('projects/drag-drop-directive/package.json'));
const tarball = resolve('dist', `${name}-${version}.tgz`);
const cwd = mkdtempSync(join(tmpdir(), 'drag-drop-consumer-'));
const run = (command, args) => execFileSync(command, args, { cwd, stdio: 'inherit' });
try {
    cpSync('consumer', cwd, { recursive: true });
    writeFileSync(join(cwd, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
    run('npm', [
        'install',
        '--no-fund',
        '--no-audit',
        '--strict-peer-deps',
        '--ignore-scripts',
        tarball,
        '@angular/common@' + angular,
        '@angular/core@' + angular,
        'typescript@' + typescript,
        ...(typesOnly ? [] : ['@angular/compiler@' + angular, '@angular/compiler-cli@' + angular]),
    ]);
    run('npm', ['ls', '--depth=0']);
    const compiler = join(cwd, 'node_modules', '.bin', typesOnly ? 'tsc' : 'ngc');
    run(compiler, ['-p', 'tsconfig.json', ...(typesOnly ? ['--noEmit'] : [])]);
    if (!typesOnly) run(process.execPath, ['runtime.mjs']);
    console.log(
        typesOnly
            ? 'PASS TypeScript 7 public types'
            : 'PASS Angular ' + angular + ' templates and runtime'
    );
} finally {
    rmSync(cwd, { recursive: true, force: true });
}
