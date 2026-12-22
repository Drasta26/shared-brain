// Everything on disk. Work and feedback are in the shared folder. The settings, own
// roles and the daily count are in a separate folder, so a program that
// only uses the shared folder can't change them.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { LIMITS, UserError, neutralise, redact, slug } from './safety.js';
import { PROVIDERS, checkModelName } from './providers.js';
import { ROLES } from './roles.js';

export const DEFAULT_SETTINGS = {
  mode: 'prompted',
  every_hours: 24,
  last_scheduled: null,
  team: [
    { provider: 'gemini', role: 'reviewer' },
    { provider: 'mistral', role: 'verifier' },
    { provider: 'deepseek', role: 'comparator', backup: 'kimi' },
  ],
};

const README = `# Shared brain

This folder is shared by your AI models. Everything here is plain text you can open.

- work/      every saved version of the work. Old versions stay here until you delete them.
- feedback/  what each reviewer said, and what your main AI decided and why.

To remove a piece of work, ask your AI to delete it, or delete its folders yourself.
`;

// Other programs can write in a shared folder, so a saved round is checked again when it is read.
function cleanRound(j, round) {
  const text = (v, max) => neutralise(typeof v === 'string' ? v : '', max);
  const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
  const date = (v) => new Date(Date.parse(v) || 0).toISOString();
  const pick = (v, options, other) => (options.includes(v) ? v : other);
  return {
    round,
    version: Number(j.version) || 0,
    started: date(j.started),
    status: pick(j.status, ['running', 'done', 'failed'], 'failed'),
    ...(j.finished && { finished: date(j.finished) }),
    reviewers: list(j.reviewers, LIMITS.teamSize).filter((r) => /^[a-z0-9-]{1,80}$/.test(r?.id)).map((r) => ({
      id: r.id,
      role: slug(r.role ?? 'unknown', 'role'),
      status: pick(r.status, ['waiting', 'done', 'failed', 'skipped'], 'failed'),
      ...(Object.hasOwn(PROVIDERS, r.writer ?? '') && Object.hasOwn(PROVIDERS, r.via ?? '') && { writer: r.writer, via: r.via, model: checkModelName(String(r.model)) }),
      ...(r.note && { note: text(r.note) }),
      ...(r.status === 'done' && {
        summary: text(r.summary),
        findings: list(r.findings, LIMITS.findings).map((f) => ({
          severity: pick(f?.severity, ['high', 'medium', 'low'], 'medium'),
          where: text(f?.where), problem: text(f?.problem, LIMITS.rawChars), suggestion: text(f?.suggestion),
        })),
      }),
      ...(r.replies && { replies: list(r.replies, LIMITS.repliesPerReviewer).map((x) => ({ defence: String(x?.defence ?? ''), answer: text(x?.answer, LIMITS.rawChars) })) }),
    })),
    ...(j.decision && { decision: { ...j.decision, when: date(j.decision.when) } }),
  };
}

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

class Folder {
  constructor(root) {
    this.root = path.resolve(root);
  }

  async open() {
    await fs.mkdir(this.root, { recursive: true });
    this.real = await fs.realpath(this.root);
    return this;
  }

  // Every path goes through here. A link that leads out of the folder is refused.
  async at(...parts) {
    const full = path.join(this.real, ...parts);
    if (!full.startsWith(this.real + path.sep)) throw new UserError('That path is outside the shared folder.');
    let p = this.real;
    for (const piece of path.relative(this.real, full).split(path.sep)) {
      p = path.join(p, piece);
      const st = await fs.lstat(p).catch((e) => { if (e.code === 'ENOENT') return null; throw e; });
      if (!st) break;
      if (st.isSymbolicLink()) throw new UserError('The shared folder contains a link to somewhere else, so it was not followed.');
    }
    return full;
  }

  async dir(...parts) {
    const p = await this.at(...parts);
    await fs.mkdir(p, { recursive: true });
    return p;
  }

  // Creates a file only if it doesn't exist yet. Returns false if it does.
  async create(file, text) {
    try {
      await fs.writeFile(await this.at(file), text, { flag: 'wx' });
      return true;
    } catch (e) {
      if (e.code === 'EEXIST') return false;
      throw e;
    }
  }

  async replace(file, text) {
    const target = await this.at(file);
    const tmp = `${target}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    await fs.writeFile(tmp, text, { flag: 'wx' });
    await fs.rename(tmp, target);
  }

  async remove(file) {
    await fs.rm(await this.at(file), { force: true });
  }

  async read(file) {
    const p = await this.at(file);
    try {
      if ((await fs.stat(p)).size > LIMITS.workChars * 4 + 1000) throw new UserError(`${file} is too large to read.`);
      return await fs.readFile(p, 'utf8');
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  }

  async names(...parts) {
    return fs.readdir(await this.at(...parts)).catch((e) => { if (e.code === 'ENOENT') return []; throw e; });
  }

  async numbers(re, ...parts) {
    return (await this.names(...parts)).map((n) => n.match(re)).filter(Boolean).map((m) => Number(m[1])).sort((a, b) => a - b);
  }

}

export class Brain extends Folder {
  constructor(root, ownFolder) {
    super(root);
    this.own = new Folder(ownFolder);
  }

  async open() {
    await super.open();
    await this.own.open();
    for (const d of ['work', 'feedback']) await this.dir(d);
    for (const d of ['roles', 'usage', 'seals']) await this.own.dir(d);
    await this.create('README.md', README);
    return this;
  }

  // --- settings and roles ---

  async settings() {
    const raw = await this.own.read('settings.json');
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    try {
      return await this.checkSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) });
    } catch {
      // Say nothing from the file itself: its words are not ours.
      throw new UserError(`The settings file is damaged, so nothing was done. Delete it to start fresh: ${path.join(this.own.root, 'settings.json')}`);
    }
  }

  async saveSettings(s) {
    const ok = await this.checkSettings(s);
    await this.own.replace('settings.json', `${JSON.stringify(ok, null, 2)}\n`);
    return ok;
  }

  async checkSettings(s) {
    if (!['prompted', 'automatic', 'scheduled'].includes(s.mode)) throw new UserError('The mode must be prompted, automatic or scheduled.');
    const hours = Number(s.every_hours);
    if (!(hours >= 1 && hours <= 720)) throw new UserError('The schedule must be between 1 and 720 hours.');
    const last = typeof s.last_scheduled === 'string' && !Number.isNaN(Date.parse(s.last_scheduled)) ? s.last_scheduled : null;
    return { mode: s.mode, every_hours: hours, last_scheduled: last, team: await this.checkTeam(s.team) };
  }

  async checkTeam(team) {
    if (!Array.isArray(team) || !team.length) throw new UserError('The team needs at least one reviewer.');
    if (team.length > LIMITS.teamSize) throw new UserError(`The team can have at most ${LIMITS.teamSize} reviewers.`);
    const seen = new Set();
    const out = [];
    for (const m of team) {
      const known = (id) => Object.hasOwn(PROVIDERS, id ?? '');
      if (!known(m?.provider)) throw new UserError(`Unknown model family. Choose from: ${Object.keys(PROVIDERS).join(', ')}.`);
      if (m.backup && !known(m.backup)) throw new UserError('Unknown backup model family.');
      if (!m.model && !PROVIDERS[m.provider].model) throw new UserError(`For ${PROVIDERS[m.provider].label}, also say which model to use.`);
      const role = slug(m.role, 'role');
      await this.role(role);
      const id = `${m.provider}-${role}`;
      if (seen.has(id)) throw new UserError(`${id} is on the team twice.`);
      seen.add(id);
      out.push({ provider: m.provider, role, ...(m.model && { model: checkModelName(m.model) }), ...(m.backup && { backup: m.backup }) });
    }
    return out;
  }

  async role(name) {
    if (Object.hasOwn(ROLES, name)) return ROLES[name];
    const text = await this.own.read(path.join('roles', `${name}.md`));
    if (!text?.trim()) throw new UserError(`There is no role called "${name}" yet. Built-in roles: ${Object.keys(ROLES).join(', ')}.`);
    return text.slice(0, LIMITS.shortTextChars);
  }

  async roleNames() {
    const own = (await this.own.names('roles')).filter((n) => /^[a-z0-9-]+\.md$/.test(n)).map((n) => n.slice(0, -3));
    return [...new Set([...Object.keys(ROLES), ...own])];
  }

  async saveRole(name, text) {
    if (Object.hasOwn(ROLES, name)) throw new UserError(`"${name}" is a built-in role. Pick another name for your own version.`);
    if (text.length > LIMITS.shortTextChars) throw new UserError('The role description is too long.');
    await this.own.replace(path.join('roles', `${name}.md`), `${text.trim()}\n`);
  }

  // --- work ---

  async workNames() {
    return (await this.names('work')).filter((n) => /^[a-z0-9-]+$/.test(n)).sort();
  }

  versions(name) {
    return this.numbers(/^v(\d+)\.md$/, 'work', name);
  }

  async saveWork(name, goal, content) {
    if (!content.trim()) throw new UserError('There is no work to save.');
    if (content.length > LIMITS.workChars) throw new UserError(`The work is too long (${content.length} characters, limit ${LIMITS.workChars}). Split it into parts.`);
    if (goal.length > LIMITS.shortTextChars) throw new UserError('The goal is too long. A few sentences is enough.');
    await this.dir('work', name);
    let v = ((await this.versions(name)).at(-1) ?? 0) + 1;
    while (!(await this.create(path.join('work', name, `v${v}.md`), content))) v++;
    await this.create(path.join('work', name, `v${v}.goal.txt`), goal);
    return v;
  }

  async work(name, version) {
    const all = await this.versions(name);
    if (!all.length) throw new UserError(`Nothing is saved under "${name}". Saved so far: ${(await this.workNames()).join(', ') || 'nothing yet'}.`);
    const v = version ?? all.at(-1);
    const content = await this.read(path.join('work', name, `v${v}.md`));
    if (content === null) throw new UserError(`"${name}" has no version ${v}.`);
    const before = all.filter((n) => n < v).at(-1);
    return {
      version: v,
      content,
      goal: (await this.read(path.join('work', name, `v${v}.goal.txt`))) ?? '',
      previous: before ? { version: before, content: await this.read(path.join('work', name, `v${before}.md`)) } : null,
      latest: v === all.at(-1),
      file: path.join(this.root, 'work', name, `v${v}.md`),
    };
  }

  async deleteWork(name) {
    for (const n of await this.rounds(name)) await fs.rm(await this.own.at(this.seal(name, n)), { force: true });
    for (const d of ['work', 'feedback']) await fs.rm(await this.at(d, name), { recursive: true, force: true });
  }

  // --- rounds of feedback ---

  rounds(name) {
    return this.numbers(/^round-(\d+)$/, 'feedback', name);
  }

  async newRound(name, info) {
    await this.dir('feedback', name);
    for (let n = ((await this.rounds(name)).at(-1) ?? 0) + 1; ; n++) {
      try {
        await fs.mkdir(await this.at('feedback', name, `round-${n}`));
        await this.saveRound(name, { round: n, ...info });
        return n;
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
      }
    }
  }

  file(name, round, file) {
    return path.join('feedback', name, `round-${round}`, file);
  }

  // A fingerprint of each round is kept outside the shared folder. It shows whether another
  // program has changed the round since we saved it.
  seal(name, round) {
    return path.join('seals', sha256(`${this.real}\n${name}\n${round}`));
  }

  async saveRound(name, info) {
    const { intact, ...rest } = info;
    const text = `${redact(JSON.stringify(rest, null, 2))}\n`;
    await this.replace(this.file(name, info.round, 'round.json'), text);
    await this.own.replace(this.seal(name, info.round), sha256(text));
  }

  async round(name, round) {
    const all = await this.rounds(name);
    if (!all.length) throw new UserError(`"${name}" has not been reviewed yet.`);
    const n = round ?? all.at(-1);
    const raw = await this.read(this.file(name, n, 'round.json'));
    if (!raw) throw new UserError(`"${name}" has no round ${n}.`);
    return { ...cleanRound(JSON.parse(raw), n), intact: (await this.own.read(this.seal(name, n))) === sha256(raw) };
  }

  // --- daily limit: one small file per call, so two programs can't both use the last one ---

  today() {
    return new Date().toISOString().slice(0, 10);
  }

  async callsToday() {
    return (await this.own.names('usage', this.today())).length;
  }

  async countCall(limit) {
    const day = this.today();
    await this.own.dir('usage', day);
    for (let n = 1; n <= limit; n++) {
      if (await this.own.create(path.join('usage', day, String(n)), '')) return;
    }
    throw new UserError(`The daily limit of ${limit} questions to other models is used up. It resets at midnight UTC.`);
  }
}
