import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Modality, ThinkingLevel } from '@google/genai';
import { SYSTEM_INSTRUCTION, MODELS } from './constants.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const DEFAULT_EXPLABS_BASE_URL = 'https://api.experientiallabs.ai';
const DEFAULT_GENSPARK_BASE_URL = 'https://www.genspark.ai/api/v1';

const ALLOWED_PROVIDER_HOSTS = new Set([
  'api.experientiallabs.ai',
  'www.genspark.ai',
  'genspark.ai',
  'generativelanguage.googleapis.com',
]);

function getValidatedBaseUrl(rawUrl: string | undefined, fallback: string): string {
  const candidate = (rawUrl || fallback).trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' || !ALLOWED_PROVIDER_HOSTS.has(parsed.hostname)) {
      return fallback;
    }
    return candidate;
  } catch {
    return fallback;
  }
}

function getValidGeminiApiKeys(): string[] {
  const rawKeys = [
    process.env.GEMINI_API_KEY,
    process.env.GEMINI_API_KEY_2,
    process.env.API_KEY,
  ];
  const seen = new Set<string>();
  for (const candidate of rawKeys) {
    const key = (candidate || '').trim();
    if (key && !key.startsWith('__AI')) {
      seen.add(key);
    }
  }
  return Array.from(seen);
}

function getExplabsConfig() {
  const apiKey = (process.env.EXPLABS_API_KEY || '').trim();
  if (!apiKey) return null;
  return {
    apiKey,
    baseUrl: getValidatedBaseUrl(process.env.EXPLABS_BASE_URL, DEFAULT_EXPLABS_BASE_URL),
    preferredModel: (process.env.EXPLABS_MODEL || '').trim(),
  };
}

function getGensparkConfig() {
  const apiKey = (process.env.GENSPARK_API_KEY || '').trim();
  if (!apiKey) return null;
  return {
    apiKey,
    baseUrl: getValidatedBaseUrl(process.env.GENSPARK_BASE_URL, DEFAULT_GENSPARK_BASE_URL),
    preferredModel: (process.env.GENSPARK_MODEL || '').trim(),
  };
}

function createGeminiClient(apiKey: string, baseUrl?: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      ...(baseUrl ? { baseUrl } : {}),
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Cache discovered model IDs per provider baseUrl for 5 minutes
const modelCache = new Map<string, { models: string[]; expiresAt: number }>();

async function discoverOpenAIModels(baseUrl: string, apiKey: string): Promise<string[]> {
  const cacheKey = `${baseUrl}:${apiKey.slice(0, 8)}`;
  const cached = modelCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.models;
  }

  const modelsUrl = baseUrl.endsWith('/v1') ? `${baseUrl}/models` : `${baseUrl}/v1/models`;
  try {
    const resp = await fetch(modelsUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'User-Agent': 'aistudio-build',
      },
    });
    if (!resp.ok) return [];
    const json: any = await resp.json();
    const list: string[] = Array.isArray(json?.data)
      ? json.data.map((m: any) => m?.id).filter((id: any): id is string => typeof id === 'string')
      : [];
    modelCache.set(cacheKey, { models: list, expiresAt: Date.now() + 5 * 60 * 1000 });
    return list;
  } catch {
    return [];
  }
}

function pickBestChatModel(
  availableModels: string[],
  preferredModel: string,
  candidates: string[]
): string {
  if (preferredModel) return preferredModel;
  if (availableModels.length > 0) {
    for (const candidate of candidates) {
      const exact = availableModels.find((m) => m === candidate);
      if (exact) return exact;
      const partial = availableModels.find((m) => m.toLowerCase().includes(candidate.toLowerCase()));
      if (partial) return partial;
    }
    return availableModels[0];
  }
  return candidates[0];
}

function parseSuggestions(rawText: string): { text: string; suggestions: string[] } {
  let text = rawText || '';
  let suggestions: string[] = [];
  const suggestionMatch = text.match(/<SUGGESTIONS>([\s\S]*?)<\/SUGGESTIONS>/);
  if (suggestionMatch) {
    try {
      const parsed = JSON.parse(suggestionMatch[1]);
      if (Array.isArray(parsed)) {
        suggestions = parsed.filter((item): item is string => typeof item === 'string');
      }
      text = text.replace(/<SUGGESTIONS>[\s\S]*?<\/SUGGESTIONS>/, '').trim();
    } catch {
      // Keep original text if JSON is malformed
    }
  }
  return { text, suggestions };
}

interface ChatProviderResult {
  providerName: string;
  text: string;
  grounding: Array<{ url: string; title: string }>;
  suggestions: string[];
}

async function callOpenAICompatibleChat(params: {
  providerName: string;
  baseUrl: string;
  apiKey: string;
  preferredModel: string;
  fallbackCandidates: string[];
  prompt: string;
  image?: string | null;
  systemInstruction?: string;
}): Promise<ChatProviderResult> {
  const {
    providerName,
    baseUrl,
    apiKey,
    preferredModel,
    fallbackCandidates,
    prompt,
    image,
    systemInstruction = SYSTEM_INSTRUCTION,
  } = params;
  const endpoint = baseUrl.endsWith('/v1')
    ? `${baseUrl}/chat/completions`
    : `${baseUrl}/v1/chat/completions`;

  const availableModels = await discoverOpenAIModels(baseUrl, apiKey);
  const model = pickBestChatModel(availableModels, preferredModel, fallbackCandidates);

  const userContent: any = image
    ? [
        ...(prompt ? [{ type: 'text', text: prompt }] : []),
        { type: 'image_url', image_url: { url: image } },
      ]
    : prompt || 'سلام';

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'User-Agent': 'aistudio-build',
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userContent },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    const err: any = new Error(errText || `Provider returned status ${response.status}`);
    err.status = response.status;
    throw err;
  }

  const data: any = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  const rawText =
    typeof content === 'string'
      ? content
      : Array.isArray(content)
        ? content.map((p: any) => p?.text || '').join('\n')
        : '';

  const { text, suggestions } = parseSuggestions(rawText);
  return { providerName, text, grounding: [], suggestions };
}

async function callGeminiCompatibleChat(params: {
  providerName: string;
  apiKey: string;
  baseUrl?: string;
  prompt?: string;
  image?: string | null;
  audio?: string | null;
  features?: { useFast?: boolean; useThinking?: boolean; useSearch?: boolean };
  systemInstruction?: string;
}): Promise<ChatProviderResult> {
  const {
    providerName,
    apiKey,
    baseUrl,
    prompt,
    image,
    audio,
    features = {},
    systemInstruction = SYSTEM_INSTRUCTION,
  } = params;
  const ai = createGeminiClient(apiKey, baseUrl);

  let modelName = MODELS.CHAT_SMART;
  if (features.useFast) modelName = MODELS.CHAT_FAST;
  if (features.useSearch) modelName = MODELS.SEARCH;

  const requestConfig: any = {
    systemInstruction,
  };

  if (features.useThinking) {
    requestConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
  } else if (features.useFast) {
    requestConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
  }

  if (features.useSearch) {
    requestConfig.tools = [{ googleSearch: {} }];
  }

  const parts: any[] = [];
  if (prompt) {
    parts.push({ text: prompt });
  }

  if (image) {
    const cleanImage = image.includes('base64,') ? image.split('base64,')[1] : image;
    const mimeMatch = image.match(/^data:([^;]+);base64,/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    parts.push({
      inlineData: {
        mimeType,
        data: cleanImage,
      },
    });
  }

  if (audio) {
    const cleanAudio = audio.includes('base64,') ? audio.split('base64,')[1] : audio;
    const mimeMatch = audio.match(/^data:([^;]+);base64,/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'audio/webm';
    parts.push({
      inlineData: {
        mimeType,
        data: cleanAudio,
      },
    });
  }

  const response = await ai.models.generateContent({
    model: modelName,
    contents: { parts },
    config: requestConfig,
  });

  const { text, suggestions } = parseSuggestions(response.text || '');
  const grounding =
    response.candidates?.[0]?.groundingMetadata?.groundingChunks
      ?.map((c: any) => ({
        url: c.web?.uri || c.maps?.uri,
        title: c.web?.title || c.maps?.title || 'Source',
      }))
      .filter((c: any) => c.url) || [];

  return { providerName, text, grounding, suggestions };
}

function handleApiError(res: express.Response, error: any, fallbackMessage: string) {
  const rawMessage = error?.message || fallbackMessage;
  const status = typeof error?.status === 'number' ? error.status : 500;

  if (
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('API key not valid') ||
    rawMessage.includes('NO_API_KEY_CONFIGURED') ||
    (status === 400 && rawMessage.includes('API key')) ||
    status === 401
  ) {
    return res.status(status === 401 ? 401 : 400).json({
      error:
        'کلید API معتبر تنظیم نشده است. لطفاً کلیدهای خود (GEMINI_API_KEY، GEMINI_API_KEY_2، EXPLABS_API_KEY یا GENSPARK_API_KEY) را در بخش Settings > Secrets وارد کنید.',
      code: 'API_KEY_INVALID',
    });
  }
  if (rawMessage.includes('PERMISSION_DENIED') || status === 403) {
    return res.status(403).json({
      error: 'دسترسی به API مجاز نیست. لطفاً کلید API خود را در Settings > Secrets بررسی کنید.',
      code: 'PERMISSION_DENIED',
    });
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || status === 429) {
    return res.status(429).json({
      error: 'سقف استفاده از API تکمیل شده است. لطفاً کلید یا اعتبار API خود را در Settings > Secrets بررسی کنید.',
      code: 'RESOURCE_EXHAUSTED',
    });
  }

  return res.status(status >= 400 && status < 600 ? status : 500).json({
    error: rawMessage,
  });
}

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

const server = http.createServer(app);

// WebSocket server for Gemini Live API
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  const { pathname } = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
  if (pathname === '/api/live') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  }
});

wss.on('connection', async (clientWs) => {
  let session: any = null;
  let isClosed = false;

  clientWs.on('close', () => {
    isClosed = true;
    if (session) {
      try {
        session.close();
      } catch {
        // ignore
      }
    }
  });

  try {
    const geminiKeys = getValidGeminiApiKeys();
    const explabs = getExplabsConfig();
    const candidates: Array<{ apiKey: string; baseUrl?: string }> = [
      ...geminiKeys.map((apiKey) => ({ apiKey })),
      ...(explabs ? [{ apiKey: explabs.apiKey, baseUrl: explabs.baseUrl }] : []),
    ];

    if (candidates.length === 0) {
      throw new Error('NO_API_KEY_CONFIGURED');
    }

    let lastError: any = null;
    for (const candidate of candidates) {
      if (isClosed) return;
      try {
        const ai = createGeminiClient(candidate.apiKey, candidate.baseUrl);
        session = await ai.live.connect({
          model: MODELS.LIVE,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
            },
            systemInstruction: SYSTEM_INSTRUCTION,
          },
          callbacks: {
            onopen: () => {
              if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(JSON.stringify({ status: 'connected' }));
              }
            },
            onmessage: (message: any) => {
              if (isClosed || clientWs.readyState !== WebSocket.OPEN) return;
              for (const part of message.serverContent?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
                }
                if (part.text) {
                  clientWs.send(JSON.stringify({ text: part.text }));
                }
              }
              if (message.serverContent?.interrupted) {
                clientWs.send(JSON.stringify({ interrupted: true }));
              }
            },
            onclose: () => {
              if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(JSON.stringify({ status: 'disconnected' }));
              }
            },
            onerror: (err: any) => {
              console.error('Gemini Live session error:', err);
              if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(JSON.stringify({ error: err.message || 'Live session error' }));
              }
            },
          },
        });
        break;
      } catch (err) {
        lastError = err;
      }
    }

    if (!session) {
      throw lastError || new Error('Failed to connect to Live API');
    }

    if (isClosed) {
      session.close();
      return;
    }

    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify({ status: 'connected' }));
    }
  } catch (error: any) {
    console.error('Failed to connect to Live API:', error);
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify({ error: error.message || 'Failed to connect to Live API' }));
      clientWs.close();
    }
    return;
  }

  clientWs.on('message', (data) => {
    try {
      const parsed = JSON.parse(data.toString());
      if (parsed.audio && session) {
        session.sendRealtimeInput({
          audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      }
    } catch (e) {
      console.error('Error processing client audio:', e);
    }
  });
});

// Chat endpoint (Text, Vision, Audio, Grounding, Thinking + Multi-API Brainstorming)
app.post('/api/chat', async (req, res) => {
  try {
    const { prompt, image, audio, features = {} } = req.body;
    const explabs = getExplabsConfig();
    const genspark = getGensparkConfig();
    const geminiKeys = getValidGeminiApiKeys();

    if (!explabs && !genspark && geminiKeys.length === 0) {
      throw new Error('NO_API_KEY_CONFIGURED');
    }

    const tasks: Array<() => Promise<ChatProviderResult>> = [];

    // Experiential Labs (supports both native Gemini & OpenAI-compatible routing)
    if (explabs) {
      tasks.push(async () => {
        if (audio || features.useSearch) {
          try {
            return await callGeminiCompatibleChat({
              providerName: 'Experiential Labs (Gemini)',
              apiKey: explabs.apiKey,
              baseUrl: explabs.baseUrl,
              prompt,
              image,
              audio,
              features,
            });
          } catch {
            // Fall through to OpenAI-compatible route
          }
        }
        try {
          return await callOpenAICompatibleChat({
            providerName: 'Experiential Labs',
            baseUrl: explabs.baseUrl,
            apiKey: explabs.apiKey,
            preferredModel: explabs.preferredModel,
            fallbackCandidates: ['gemini-3.8-flash', 'gemini-4-argon', 'gpt-6-luna', 'gpt-4o'],
            prompt: prompt || (audio ? 'کاربر یک پیام صوتی ارسال کرده است.' : ''),
            image,
          });
        } catch {
          return await callGeminiCompatibleChat({
            providerName: 'Experiential Labs (Gemini)',
            apiKey: explabs.apiKey,
            baseUrl: explabs.baseUrl,
            prompt,
            image,
            audio,
            features,
          });
        }
      });
    }

    // Direct Google Gemini API keys (Key 1, Key 2, etc.)
    geminiKeys.forEach((apiKey, index) => {
      tasks.push(() =>
        callGeminiCompatibleChat({
          providerName: `Gemini Key ${index + 1}`,
          apiKey,
          prompt,
          image,
          audio,
          features,
        })
      );
    });

    // Genspark Router
    if (genspark && !audio) {
      tasks.push(() =>
        callOpenAICompatibleChat({
          providerName: 'Genspark',
          baseUrl: genspark.baseUrl,
          apiKey: genspark.apiKey,
          preferredModel: genspark.preferredModel,
          fallbackCandidates: ['claude-sonnet-5-5', 'gemini', 'gpt-4o', 'deepseek'],
          prompt: prompt || '',
          image,
        })
      );
    }

    // Brainstorming ("همفکری") mode when Thinking is enabled or multi-key collaboration is active (non-fast)
    const shouldBrainstorm = !features.useFast && tasks.length >= 2 && Boolean(features.useThinking);

    if (shouldBrainstorm) {
      const settled = await Promise.allSettled(tasks.slice(0, 3).map((fn) => fn()));
      const successes = settled
        .filter((r): r is PromiseFulfilledResult<ChatProviderResult> => r.status === 'fulfilled' && Boolean(r.value.text))
        .map((r) => r.value);

      if (successes.length === 0) {
        const firstRejection = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
        throw firstRejection?.reason || new Error('All configured AI providers failed');
      }

      if (successes.length === 1) {
        const single = successes[0];
        return res.json({
          text: single.text,
          grounding: single.grounding,
          suggestions: single.suggestions,
        });
      }

      // Merge grounding URLs across all successful answers
      const mergedGroundingMap = new Map<string, { url: string; title: string }>();
      for (const s of successes) {
        for (const g of s.grounding) {
          if (g.url && !mergedGroundingMap.has(g.url)) {
            mergedGroundingMap.set(g.url, g);
          }
        }
      }

      const synthesisPrompt = [
        `سوال کاربر:\n${prompt || '(فایل صوتی یا تصویری ارسال شده)'}`,
        `\nنظرات چند مدل هوشمند مکانیک و برق خودرو برای همفکری:`,
        ...successes.map((s, idx) => `--- نظر کارشناس ${idx + 1} (${s.providerName}) ---\n${s.text}`),
        `\nوظیفه تو: به عنوان سرمهندس مکانیک و برق خودرو، تمام نکات دقیق، ایمنی و فنی این نظرات را با هم ترکیب کن، موارد تکراری را حذف کن، تناقض‌ها را اصلاح کن و یک پاسخ یکپارچه، جامع و دقیق مطابق قالب استاندارد همیشگی (با بخش‌های مشخص و تگ <SUGGESTIONS> در انتها) ارائه بده.`,
      ].join('\n\n');

      // Synthesize using the best available Gemini or OpenAI-compatible key
      const synthesizerKey = geminiKeys[0];
      try {
        if (synthesizerKey) {
          const synthesized = await callGeminiCompatibleChat({
            providerName: 'Consensus Synthesizer',
            apiKey: synthesizerKey,
            prompt: synthesisPrompt,
            features: { useThinking: true },
          });
          return res.json({
            text: synthesized.text,
            grounding: Array.from(mergedGroundingMap.values()),
            suggestions:
              synthesized.suggestions.length > 0
                ? synthesized.suggestions
                : successes[0].suggestions,
          });
        } else if (explabs) {
          const synthesized = await callOpenAICompatibleChat({
            providerName: 'Consensus Synthesizer',
            baseUrl: explabs.baseUrl,
            apiKey: explabs.apiKey,
            preferredModel: explabs.preferredModel,
            fallbackCandidates: ['gemini-3.8-flash', 'gemini-4-argon', 'gpt-6-luna', 'gpt-4o'],
            prompt: synthesisPrompt,
          });
          return res.json({
            text: synthesized.text,
            grounding: Array.from(mergedGroundingMap.values()),
            suggestions:
              synthesized.suggestions.length > 0
                ? synthesized.suggestions
                : successes[0].suggestions,
          });
        }
      } catch {
        // If synthesis fails, gracefully return the strongest individual answer
      }

      return res.json({
        text: successes[0].text,
        grounding: Array.from(mergedGroundingMap.values()),
        suggestions: successes[0].suggestions,
      });
    }

    // Standard mode: sequential failover across all configured providers & Gemini keys
    let lastError: any = null;
    for (const task of tasks) {
      try {
        const result = await task();
        return res.json({
          text: result.text,
          grounding: result.grounding,
          suggestions: result.suggestions,
        });
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error('All configured AI providers failed');
  } catch (error: any) {
    console.error('Chat API Error:', error);
    handleApiError(res, error, 'Error processing chat request');
  }
});

// Image Generation endpoint
app.post('/api/image/generate', async (req, res) => {
  try {
    const { prompt } = req.body;
    const explabs = getExplabsConfig();
    const geminiKeys = getValidGeminiApiKeys();

    if (!explabs && geminiKeys.length === 0) {
      throw new Error('NO_API_KEY_CONFIGURED');
    }

    const clients: GoogleGenAI[] = [
      ...(explabs ? [createGeminiClient(explabs.apiKey, explabs.baseUrl)] : []),
      ...geminiKeys.map((k) => createGeminiClient(k)),
    ];

    let lastError: any = null;
    for (const ai of clients) {
      try {
        const response = await ai.models.generateContent({
          model: MODELS.IMAGE_GEN,
          contents: { parts: [{ text: prompt }] },
          config: { imageConfig: { aspectRatio: '16:9' } },
        });
        for (const part of response.candidates?.[0]?.content?.parts || []) {
          if (part.inlineData?.data) {
            const mime = part.inlineData.mimeType || 'image/png';
            return res.json({ url: `data:${mime};base64,${part.inlineData.data}`, prompt });
          }
        }
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error('No image generated');
  } catch (error: any) {
    console.error('Image Gen Error:', error);
    handleApiError(res, error, 'Image generation failed');
  }
});

// Image Edit endpoint
app.post('/api/image/edit', async (req, res) => {
  try {
    const { prompt, image } = req.body;
    const cleanImage = image.includes('base64,') ? image.split('base64,')[1] : image;
    const mimeMatch = image.match(/^data:([^;]+);base64,/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';

    const explabs = getExplabsConfig();
    const geminiKeys = getValidGeminiApiKeys();

    if (!explabs && geminiKeys.length === 0) {
      throw new Error('NO_API_KEY_CONFIGURED');
    }

    const clients: GoogleGenAI[] = [
      ...(explabs ? [createGeminiClient(explabs.apiKey, explabs.baseUrl)] : []),
      ...geminiKeys.map((k) => createGeminiClient(k)),
    ];

    let lastError: any = null;
    for (const ai of clients) {
      try {
        const response = await ai.models.generateContent({
          model: MODELS.IMAGE_EDIT,
          contents: {
            parts: [{ inlineData: { mimeType, data: cleanImage } }, { text: prompt }],
          },
        });
        for (const part of response.candidates?.[0]?.content?.parts || []) {
          if (part.inlineData?.data) {
            const mime = part.inlineData.mimeType || 'image/png';
            return res.json({ url: `data:${mime};base64,${part.inlineData.data}`, prompt });
          }
        }
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error('No edited image returned');
  } catch (error: any) {
    console.error('Image Edit Error:', error);
    handleApiError(res, error, 'Image edit failed');
  }
});

// Text-to-Speech endpoint
app.post('/api/tts', async (req, res) => {
  try {
    const { text } = req.body;
    const explabs = getExplabsConfig();
    const geminiKeys = getValidGeminiApiKeys();

    if (!explabs && geminiKeys.length === 0) {
      throw new Error('NO_API_KEY_CONFIGURED');
    }

    const clients: GoogleGenAI[] = [
      ...(explabs ? [createGeminiClient(explabs.apiKey, explabs.baseUrl)] : []),
      ...geminiKeys.map((k) => createGeminiClient(k)),
    ];

    let lastError: any = null;
    for (const ai of clients) {
      try {
        const response = await ai.models.generateContent({
          model: MODELS.TTS,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text,
                  speechMetadata: { style: 'Experienced professional mechanic advisor' },
                },
              ],
            },
          ],
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } } },
          },
        });
        const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (base64Audio) return res.json({ audio: base64Audio });
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error('No audio generated');
  } catch (error: any) {
    console.error('TTS Error:', error);
    handleApiError(res, error, 'TTS generation failed');
  }
});

// Vite middleware for dev or static serving in production
if (!isProduction) {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
} else {
  const distPath = path.resolve(__dirname, 'dist');
  app.use(express.static(distPath));
  app.use((_req, res) => {
    res.sendFile(path.resolve(distPath, 'index.html'));
  });
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on http://0.0.0.0:${PORT}`);
});
