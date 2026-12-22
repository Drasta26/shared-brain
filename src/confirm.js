// Asks the user directly, in a window of the computer itself. The question doesn't pass
// through the main AI, and nothing it says to this tool counts as a yes.
// If no window can be shown, or nobody answers, the answer is no.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { UserError, stripInvisible } from './safety.js';

const WAIT_MS = 110_000;
const TITLE = 'Shared Brain';

// The message is always handed over as data, never as part of a script.
// yes and no say how each kind of window reports a pressed button. Anything else is no answer.
function windowFor(message) {
  if (process.platform === 'darwin') {
    return { file: '/usr/bin/osascript', args: [
      '-e', 'on run argv',
      '-e', 'try', '-e', 'activate', '-e', 'end try',
      '-e', `return button returned of (display dialog (item 1 of argv) with title "${TITLE}" buttons {"No", "Yes"} default button "No" cancel button "No" with icon caution)`,
      '-e', 'end run', message],
    yes: (code, out) => code === 0 && out === 'Yes', no: (code, out, err) => err.includes('-128') };
  }
  if (process.platform === 'win32') {
    const root = process.env.SystemRoot || 'C:\\Windows';
    return { file: path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), args: ['-NoProfile', '-Command',
      'Add-Type -AssemblyName System.Windows.Forms; '
      + '$top = New-Object System.Windows.Forms.Form -Property @{TopMost=$true}; '
      + `$r = [System.Windows.Forms.MessageBox]::Show($top, $env:SHARED_BRAIN_MESSAGE, '${TITLE}', 'YesNo', 'Warning', 'Button2'); `
      + '[Console]::Out.Write($r)'],
    yes: (code, out) => code === 0 && out === 'Yes', no: (code, out) => out === 'No' };
  }
  if (fs.existsSync('/usr/bin/zenity')) {
    return { file: '/usr/bin/zenity', args: ['--question', `--title=${TITLE}`, '--no-markup', '--default-cancel', '--ok-label=Yes', '--cancel-label=No', '--width=520', `--text=${message}`],
      // zenity also stops with code 1 when it can't open, so look for the messages of a
      // missing screen. Other warnings are normal, also after a real No.
      yes: (code) => code === 0, no: (code, out, err) => code === 1 && !/open display|authorization required|no protocol specified/i.test(err) };
  }
  return null;
}

// The window's program gets only what it needs to appear. It never gets the API keys.
const PASS_ON = ['SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'HOME', 'LANG', 'DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS'];

const open = new Set();
// Called when the tool stops, so no window is left behind.
export function closeWindows() {
  for (const child of open) child.kill();
}

let queue = Promise.resolve();
let refusals = 0;
let pausedUntil = 0;

// scheduled: the user's own schedule asks, not the AI, so the pause after a no doesn't apply.
export function confirm(message, signal, { scheduled = false } = {}) {
  const next = queue.then(() => show(message, signal, scheduled));
  queue = next.catch(() => {});
  return next;
}

const fail = (message, extra) => Object.assign(new UserError(message), extra);

async function show(text, signal, scheduled) {
  const message = stripInvisible(text);
  const w = windowFor(message);
  if (!w) throw fail('This needs the user\'s OK in a window, and this computer can\'t show one, so nothing was done. On Linux, install "zenity".', { noAnswer: true });
  if (signal?.aborted) throw fail('The request was cancelled, so nothing was done.', { noAnswer: true });
  const wait = Math.ceil((pausedUntil - performance.now()) / 1000);
  if (!scheduled && wait > 0) {
    throw fail(`The user did not say yes to the last window, so windows are paused for ${wait} more seconds. Nothing was done. Talk to the user in the chat first.`, { noAnswer: true });
  }
  const env = Object.fromEntries(PASS_ON.filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
  // Without this, text in other alphabets can stop the window from opening.
  if (process.platform !== 'win32') env.LC_ALL = process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8';
  const start = performance.now();
  const answer = await new Promise((resolve) => {
    const child = execFile(w.file, w.args, { env: { ...env, SHARED_BRAIN_MESSAGE: message }, signal, timeout: WAIT_MS, windowsHide: true }, (err, out, errText) => {
      const seen = [err ? err.code : 0, String(out).trim(), String(errText)];
      open.delete(child);
      // An answer that comes after the time limit or a cancelled request never counts.
      if (signal?.aborted) resolve('cancelled');
      else if (err?.killed || performance.now() - start >= WAIT_MS) resolve('late');
      else resolve(w.yes(...seen) ? 'yes' : w.no(...seen) ? 'no' : 'broken');
    });
    if (child) open.add(child);
  });
  if (answer === 'yes') {
    refusals = 0;
    return;
  }
  // Each no in a row doubles the pause, so the AI can't wear the user down.
  if (!scheduled) pausedUntil = performance.now() + Math.min(30_000 * 2 ** refusals++, 600_000);
  if (answer === 'no') throw fail('The user said no in the window, so nothing was done. Don\'t try again unless the user asks.', { saidNo: true });
  throw fail({
    late: `The window opened, but nobody answered within ${WAIT_MS / 1000} seconds, so it was closed and nothing was done. It opens on the computer where this tool runs, not on a phone. Ask the user in the chat if they want to try again.`,
    cancelled: 'The request was cancelled before the user answered the window, so nothing was done.',
    broken: 'The window could not be shown on the computer, so nobody was asked and nothing was done. Tell the user. Restarting the app may help.',
  }[answer], { noAnswer: true });
}
