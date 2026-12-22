// One small adapter per model company. Addresses are fixed here on purpose:
// nobody, including a tricked model, can point the tool at another server.
import { LIMITS, UserError, neutralise, redact, refuseSecrets } from './safety.js';

const chat = (base, tokenField = 'max_tokens', extra = {}) => ({
  url: `${base}/chat/completions`,
  modelsUrl: `${base}/models`,
  headers: (key) => (key ? { authorization: `Bearer ${key}` } : {}),
  body: (model, system, user, tokens) => ({
    model,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    [tokenField]: tokens,
    ...extra,
  }),
  text: (json) => {
    const c = json?.choices?.[0]?.message?.content;
    return Array.isArray(c) ? c.filter((p) => p?.type === 'text').map((p) => p.text).join('') : c;
  },
  cutOff: (json) => json?.choices?.[0]?.finish_reason === 'length',
});

export const PROVIDERS = {
  gemini: { label: 'Gemini', env: 'GEMINI_API_KEY', model: 'gemini-3.8-flash', viaOpenRouter: 'google/gemini-3.8-flash',
    api: chat('https://generativelanguage.googleapis.com/v1beta/openai') },
  mistral: { label: 'Mistral', env: 'MISTRAL_API_KEY', model: 'mistral-large-4-0', viaOpenRouter: 'mistralai/mistral-large-4-0',
    api: chat('https://api.mistral.ai/v1') },
  deepseek: { label: 'DeepSeek', env: 'DEEPSEEK_API_KEY', model: 'deepseek-v4-pro', viaOpenRouter: 'deepseek/deepseek-v4-pro',
    api: chat('https://api.deepseek.com') },
  kimi: { label: 'Kimi', env: 'MOONSHOT_API_KEY', model: 'kimi-k3.1-pro', viaOpenRouter: 'moonshotai/kimi-k3.1-pro',
    api: chat('https://api.moonshot.ai/v1', 'max_completion_tokens') },
  chatgpt: { label: 'ChatGPT', env: 'OPENAI_API_KEY', model: 'gpt-6.2-sol', viaOpenRouter: 'openai/gpt-6.2-sol',
    api: chat('https://api.openai.com/v1', 'max_completion_tokens', { store: false }) },
  claude: { label: 'Claude', env: 'ANTHROPIC_API_KEY', model: 'claude-opus-5-6', viaOpenRouter: 'anthropic/claude-opus-5.5',
    api: {
      url: 'https://api.anthropic.com/v1/messages',
      modelsUrl: 'https://api.anthropic.com/v1/models?limit=100',
      headers: (key) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }),
      body: (model, system, user, tokens) => ({ model, max_tokens: tokens, system, messages: [{ role: 'user', content: user }] }),
      text: (json) => json?.content?.filter((b) => b?.type === 'text').map((b) => b.text).join(''),
      cutOff: (json) => json?.stop_reason === 'max_tokens',
    } },
  openrouter: { label: 'OpenRouter', env: 'OPENROUTER_API_KEY', model: null,
    // Only use services that don't keep or train on the text.
    api: chat('https://openrouter.ai/api/v1', 'max_tokens', { provider: { data_collection: 'deny' } }) },
  local: { label: 'Ollama on this computer', env: null, model: null, api: chat('http://127.0.0.1:11434/v1') },
};

const MODEL_NAME = /^[~A-Za-z0-9][A-Za-z0-9._:/@-]{0,99}$/;
export function checkModelName(name) {
  if (!MODEL_NAME.test(name)) throw new UserError('That model name has characters that model names never use.');
  return name;
}

export const readKeys = (env) => Object.fromEntries(
  Object.entries(PROVIDERS).filter(([, p]) => p.env).map(([id, p]) => {
    const v = (env[p.env] ?? '').trim();
    // An unfilled box in the install form can arrive as its "${...}" placeholder.
    return [id, v.startsWith('${') ? '' : v];
  }),
);

// Decides how to reach a team member: its own key first, then OpenRouter, then its backup.
export function route(member, keys) {
  const direct = (id, model) => {
    const p = PROVIDERS[id];
    const name = model ?? p.model;
    if (!name) return null;
    if (id === 'local' || keys[id]) return { provider: id, writer: id, model: name, api: p.api, key: keys[id] ?? '' };
    // A hand-picked model name differs on OpenRouter, so only our own defaults are mapped.
    if (!model && keys.openrouter && p.viaOpenRouter) {
      return { provider: 'openrouter', writer: id, model: p.viaOpenRouter, api: PROVIDERS.openrouter.api, key: keys.openrouter };
    }
    return null;
  };
  return direct(member.provider, member.model) ?? (member.backup ? direct(member.backup) : null);
}

// Who receives the text, always with the exact model.
export const company = (to) => {
  if (to.provider === 'openrouter') return `${to.model}, through OpenRouter`;
  if (to.provider === 'local') return `${to.model}, in ${PROVIDERS.local.label}`;
  return `${PROVIDERS[to.provider].label} (${to.model})`;
};

// Ollama can pass a request on to its own cloud, through the same address on this computer.
// So a model counts as local only if Ollama lists it as stored here. Any doubt means no.
export async function checkLocal(to) {
  if (to.provider !== 'local') return;
  const no = (why) => new UserError(`${why} Nothing was sent. Choose a model stored on this computer, named exactly as "ollama list" shows it.`);
  if (/cloud/i.test(to.model)) throw no(`"${to.model}" looks like an Ollama cloud model, which does not run on this computer.`);
  const { models } = await request(to, 'http://127.0.0.1:11434/api/tags', { method: 'GET' });
  const names = [to.model, `${to.model}:latest`];
  const found = (Array.isArray(models) ? models : []).filter((m) => names.includes(m?.name));
  if (found.length !== 1) throw no(`Ollama does not list "${to.model}" on this computer.`);
  // A cloud model is only a tiny pointer file.
  if (found[0].remote_host || found[0].remote_model || !(found[0].size > 1_000_000)) throw no(`"${to.model}" is an Ollama cloud model, which does not run on this computer.`);
}

async function readLimited(res) {
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.length;
    if (size > LIMITS.responseBytes) throw new UserError('The answer was too large, so it was dropped.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

// In plain words: what to do when a service says the money doesn't reach.
function creditError(target, raw, retryAfter) {
  let source;
  try { source = JSON.parse(raw)?.error?.metadata?.limit_source; } catch { /* not every service says why */ }
  const name = PROVIDERS[target.provider]?.label ?? 'this service';
  if (source === 'openrouter_in_flight_budget' && Number(retryAfter) > 0) {
    const err = new UserError(`${name} is still handling earlier requests on a low balance. Wait a minute and ask again, or add a little credit. (code 402)`);
    err.retry = true;
    err.waitMs = Math.min(Number(retryAfter), 30) * 1000;
    return err;
  }
  return new UserError(source === 'openrouter_key_limit'
    ? `The spending limit on your ${name} key is used up. Raise that limit on the ${name} website, then ask again. (code 402)`
    : `Your ${name} balance is too low for this model. Add a little credit on the ${name} website, then ask again. (code 402)`);
}

async function request(target, url, init) {
  let res;
  let raw;
  try {
    res = await fetch(url, {
      ...init,
      headers: { 'content-type': 'application/json', ...target.api.headers(target.key) },
      redirect: 'error',
      signal: AbortSignal.timeout(LIMITS.timeoutMs),
    });
    raw = await readLimited(res);
  } catch (e) {
    if (e instanceof UserError) throw e;
    throw new UserError(e?.name === 'TimeoutError' ? 'It took too long to answer.' : 'Could not reach it. Check the internet connection.');
  }
  if (res.status === 402) throw creditError(target, raw, res.headers.get('retry-after'));
  if (!res.ok) {
    const hint = {
      400: 'It refused the request.', 401: 'The API key was not accepted.',      403: 'The API key is not allowed to do this.', 404: 'The model was not found. It may have been renamed, or (on OpenRouter) no service for it meets the privacy setting.',
      429: 'Too many requests, or the account is out of credit.',
    }[res.status] ?? 'The service had a problem.';
    const err = new UserError(`${hint} (code ${res.status}) It said: ${neutralise(raw, 200).replace(/\s+/g, ' ')}`);
    err.retry = res.status === 429 || res.status >= 500;
    throw err;
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new UserError('The answer could not be read.');
  }
}

// Sends one plain text question. No tools are ever offered, so a reviewer can only write text back.
export async function ask(target, system, user, countCall) {
  refuseSecrets(`${system}\n${user}`);
  await checkLocal(target);
  const first = await askOnce(target, system, user, LIMITS.outputTokens, countCall);
  const json = target.api.cutOff(first) ? await askOnce(target, system, user, LIMITS.outputTokensLong, countCall) : first;
  const text = target.api.text(json);
  if (target.api.cutOff(json)) throw new UserError('Its answer was cut off for being too long, so it was dropped.');
  if (typeof text !== 'string' || !text.trim()) throw new UserError('It gave an empty answer or declined.');
  return redact(text);
}

async function askOnce(target, system, user, tokens, countCall) {
  const init = { method: 'POST', body: JSON.stringify(target.api.body(target.model, system, user, tokens)) };
  for (let attempt = 0; ; attempt++) {
    await countCall();
    try {
      return await request(target, target.api.url, init);
    } catch (e) {
      if (!e.retry || attempt > 0) throw e;
      await new Promise((r) => setTimeout(r, e.waitMs ?? 3000));
    }
  }
}

export async function listModels(id, keys) {
  const p = PROVIDERS[id];
  if (p.env && !keys[id]) throw new UserError(`No API key is set for ${p.label}.`);
  const json = await request({ api: p.api, key: keys[id] ?? '' }, p.api.modelsUrl, { method: 'GET' });
  return (json.data ?? []).map((m) => String(m?.id ?? '').replace(/^models\//, ''))
    .filter((m) => MODEL_NAME.test(m)).sort().slice(0, 500);
}
