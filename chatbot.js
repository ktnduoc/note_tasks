const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const cerebras = 'https://api.cerebras.ai/v1';
const openRouter = 'https://openrouter.ai/api/v1';
const groq = 'https://api.groq.com/openai/v1';
const openRouterModels = {
  kimi: 'moonshotai/kimi-k2.6',
  gptoss: 'openai/gpt-oss-120b:free',
  gemma31b: 'google/gemma-4-31b-it:free',
  nemotron: 'nvidia/nemotron-3-super-120b-a12b:free',
};
const requests = new Map();
const minute = 60_000;

function getProvider(name) {
  if (name === 'groq') {
    return { base: groq, model: 'openai/gpt-oss-120b', keys: [process.env.GROQ_API_KEY].filter(Boolean) };
  }
  if (name === 'routerfree') {
    return { base: openRouter, model: 'openrouter/free', keys: [process.env.OPENROUTER_API_KEY].filter(Boolean) };
  }

  const openRouterKey = process.env.KIMI_API_KEY;
  if (name !== 'oss' && openRouterKey) {
    return { base: openRouter, model: openRouterModels[name], keys: [openRouterKey] };
  }

  const keys = ['CHATBOT_API_KEY', ...[2, 3, 4, 5].map(index => 'CHATBOT_API_KEY_V' + index)]
    .map(name => process.env[name]).filter(Boolean);
  return {
    base: cerebras,
    model: process.env.CHATBOT_MODEL || 'gpt-oss-120b',
    keys: [...new Set(keys)],
  };
}

function isRateLimited(req) {
  const now = Date.now();
  for (const [ip, entry] of requests) {
    if (entry.expires <= now) requests.delete(ip);
  }
  const ip = (req.get('x-vercel-forwarded-for') || req.ip).split(',')[0].trim();
  const entry = requests.get(ip) || { count: 0, expires: now + minute };
  if (entry.count >= 12 || requests.size >= 2048 && !requests.has(ip)) return true;
  entry.count++;
  requests.set(ip, entry);
  return false;
}

module.exports = async function chatbot(req, res) {
  if (req.get('sec-fetch-site') === 'cross-site') {
    return res.status(403).json({ message: 'Chỉ hỗ trợ chatbot từ trang NoteTasks.' });
  }

  const { model, messages, tools } = req.body || {};
  const roles = new Set(['system', 'user', 'assistant']);
  if ((!['oss', 'groq', 'routerfree'].includes(model) && !Object.hasOwn(openRouterModels, model)) ||
      !Array.isArray(messages) || messages.length < 2 || messages.length > 13 ||
      !messages.every(message => roles.has(message?.role) && typeof message.content === 'string') ||
      !Array.isArray(tools) || tools.length > 20 || !tools.every(tool => tool?.type === 'function')) {
    return res.status(400).json({ message: 'Yêu cầu chatbot không hợp lệ.' });
  }

  const provider = getProvider(model);
  if (!provider.keys.length) {
    const variable = { groq: 'GROQ_API_KEY', routerfree: 'OPENROUTER_API_KEY' }[model];
    return res.status(503).json({ message: variable
      ? 'Chưa khai báo ' + variable + ' trên máy chủ.'
      : 'Chưa có cấu hình kết nối mô hình AI. Các lệnh như /help và /add vẫn dùng được.' });
  }
  if (isRateLimited(req)) {
    return res.status(429).json({ message: 'Chatbot đang nhận quá nhiều yêu cầu. Thử lại sau một phút.' });
  }

  const controller = new AbortController();
  res.once('close', () => controller.abort());
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]);
  let status = 502;
  try {
    for (const key of provider.keys) {
      const upstream = await fetch(provider.base + '/chat/completions', {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({
          model: provider.model,
          messages: messages.map(({ role, content }) => ({ role, content })),
          ...(tools.length && { tools, tool_choice: 'auto' }),
          stream: true,
          ...(provider.base === openRouter ? { max_tokens: 1000 } : { max_completion_tokens: 1000 }),
          ...(provider.base === groq && { reasoning_effort: 'low' }),
        }),
        signal,
      });

      if (upstream.ok && upstream.body && upstream.headers.get('content-type')?.includes('text/event-stream')) {
        res.set({
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
        });
        await pipeline(Readable.fromWeb(upstream.body), res);
        return;
      }

      await upstream.body?.cancel();
      status = [402, 429].includes(upstream.status) ? upstream.status : 502;
      if (![401, 403, 429].includes(upstream.status)) break;
    }
  } catch (error) {
    if (error.name === 'TimeoutError') status = 504;
  }

  if (!res.headersSent && !res.destroyed) {
    const messages = {
      402: 'Nhà cung cấp AI yêu cầu thanh toán. Gõ /model để chọn mô hình khác.',
      429: 'Mô hình AI đang giới hạn yêu cầu. Thử lại sau hoặc gõ /model để chuyển mô hình.',
    };
    res.status(status).json({ message: messages[status] || 'Mô hình AI chưa phản hồi. Bạn có thể thử lại hoặc gõ /model để chuyển mô hình.' });
  }
};
