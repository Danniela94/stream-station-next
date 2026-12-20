import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const scripts = ['desktop/launch-tray.ps1', 'device/ss550-read-host.ps1'];
const root = fileURLToPath(new URL('../', import.meta.url));

test('PowerShell scripts carry a UTF-8 signature for Windows PowerShell 5.1', () => {
  for (const script of scripts) {
    const bytes = readFileSync(new URL('../' + script, import.meta.url));
    assert.equal(bytes.subarray(0, 3).toString('hex'), 'efbbbf', script);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    assert.match(text, /^#requires -version 5\.1/, script);
    assert.doesNotMatch(text, /Ã[\u0080-\u00bf]|â€|\ufffd/, script);
  }
});

test('the Windows launcher parser reads Spanish text without executing the scripts', {
  skip: process.platform !== 'win32'
}, () => {
  // Encode the parser output as ASCII so the console code page cannot affect the comparison.
  const command = [
    "$ErrorActionPreference = 'Stop'",
    "foreach ($file in @('desktop/launch-tray.ps1', 'device/ss550-read-host.ps1')) {",
    '  $tokens = $null; $errors = $null',
    '  $ast = [System.Management.Automation.Language.Parser]::ParseFile((Resolve-Path -LiteralPath $file).Path, [ref]$tokens, [ref]$errors)',
    '  if ($errors.Count) { throw $errors[0] }',
    '  [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($ast.Extent.Text))',
    '}'
  ].join('\n');
  const output = execFileSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command], {
    cwd: root, windowsHide: true, encoding: 'ascii'
  });
  const [tray, reader] = output.trim().split(/\r?\n/).map(line => Buffer.from(line, 'base64').toString('utf8'));
  assert.ok(tray.includes('Iniciando el servidor local…'));
  assert.ok(tray.includes('La ventana se abrirá automáticamente.'));
  assert.ok(tray.includes('Stream Station Next · error de conexión'));
  assert.ok(tray.includes('Seleccionar aplicación, archivo o acceso directo'));
  assert.ok(reader.includes('Falló la lectura HID.'));
});
