import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addCustomApiKey,
  claimAdminCredentials,
  deleteCustomKey,
  executeWithFailover,
  listPublicKeys,
  moveCustomKeyUp,
  needsAdminSetup,
  resetKeyStatus,
  toggleKeyEnabled,
  verifyAdminLogin,
  verifySessionToken,
  verifySingleKeyById,
} from './server/adminPool.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);

interface SingleTtsBody {
  text?: string;
  voiceName?: string;
  style?: string;
  expressive?: boolean;
}

interface DialogueSpeakerConfig {
  name?: string;
  voiceName?: string;
  style?: string;
}

interface DialogueLineInput {
  speaker?: string;
  text?: string;
}

interface DialogueTtsBody {
  speakers?: DialogueSpeakerConfig[];
  lines?: DialogueLineInput[];
}

function requireAdmin(req: Request, res: Response): string | null {
  const user = verifySessionToken(req.headers.authorization);
  if (!user) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return null;
  }
  return user;
}

function findInlineAudioBase64(response: unknown): string | undefined {
  const res = response as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { data?: string; mimeType?: string };
        }>;
      };
    }>;
  };
  const parts = res?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return undefined;
  for (const part of parts) {
    if (part?.inlineData?.data) {
      return part.inlineData.data;
    }
  }
  return undefined;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Admin auth & API key pool routes
  app.get('/api/admin/status', (req: Request, res: Response) => {
    const authedUser = verifySessionToken(req.headers.authorization);
    res.json({
      needsSetup: needsAdminSetup(),
      authenticated: Boolean(authedUser),
      username: authedUser,
    });
  });

  app.post('/api/admin/claim', (req: Request, res: Response) => {
    const body = (req.body || {}) as { username?: string; password?: string };
    const result = claimAdminCredentials(
      typeof body.username === 'string' ? body.username : '',
      typeof body.password === 'string' ? body.password : ''
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ token: result.token, username: result.username });
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const body = (req.body || {}) as { username?: string; password?: string };
    const result = verifyAdminLogin(
      typeof body.username === 'string' ? body.username : '',
      typeof body.password === 'string' ? body.password : ''
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ token: result.token, username: result.username });
  });

  app.get('/api/admin/keys', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    res.json({ keys: listPublicKeys() });
  });

  app.post('/api/admin/keys', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const body = (req.body || {}) as { label?: string; apiKey?: string };
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const label = typeof body.label === 'string' ? body.label.trim() : '';
    if (apiKey.length < 16) {
      res.status(400).json({ error: 'Please enter a valid Gemini API key.' });
      return;
    }
    const created = addCustomApiKey(label, apiKey);
    res.status(201).json({ key: created, keys: listPublicKeys() });
  });

  app.patch('/api/admin/keys/:id', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const id = req.params.id;
    const body = (req.body || {}) as {
      action?: 'toggle' | 'reset' | 'move_up';
      enabled?: boolean;
    };

    let updated = false;
    if (body.action === 'toggle' && typeof body.enabled === 'boolean') {
      updated = toggleKeyEnabled(id, body.enabled);
    } else if (body.action === 'reset') {
      updated = resetKeyStatus(id);
    } else if (body.action === 'move_up') {
      updated = moveCustomKeyUp(id);
    }

    if (!updated) {
      res.status(404).json({ error: 'Key not found or cannot be moved.' });
      return;
    }
    res.json({ keys: listPublicKeys() });
  });

  app.post('/api/admin/keys/:id/verify', async (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const result = await verifySingleKeyById(req.params.id);
    res.json({ ...result, keys: listPublicKeys() });
  });

  app.delete('/api/admin/keys/:id', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    const deleted = deleteCustomKey(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Custom key not found.' });
      return;
    }
    res.json({ keys: listPublicKeys() });
  });

  // TTS Generation Routes with automatic API key failover
  app.post('/api/tts/single', async (req: Request, res: Response) => {
    const body = (req.body || {}) as SingleTtsBody;
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const voiceName =
      typeof body.voiceName === 'string' && ALLOWED_VOICES.has(body.voiceName)
        ? body.voiceName
        : 'Kore';
    const style = typeof body.style === 'string' ? body.style.trim() : '';
    const expressive = Boolean(body.expressive);

    if (!text) {
      res.status(400).json({ error: 'Please enter some text to convert to voice.' });
      return;
    }
    if (text.length > 4000) {
      res.status(400).json({ error: 'Text exceeds the 4,000-character limit per generation.' });
      return;
    }

    const model = expressive ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts';

    try {
      const part: { text: string; speechMetadata?: { style: string } } = { text };
      if (style) {
        part.speechMetadata = { style };
      }

      const { result: response } = await executeWithFailover((ttsAi) =>
        ttsAi.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [part],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        })
      );

      const audioBase64 = findInlineAudioBase64(response);
      if (!audioBase64) {
        res
          .status(502)
          .json({ error: 'No audio data was returned for this script. Try adjusting the text or style.' });
        return;
      }

      res.json({
        audioBase64,
        mimeType: 'audio/wav',
        model,
        voiceName,
      });
    } catch (err) {
      const errorObj = err as Error & { status?: number };
      const status = errorObj.status && errorObj.status >= 400 ? errorObj.status : 500;
      res.status(status).json({ error: errorObj.message || 'Speech generation failed.' });
    }
  });

  app.post('/api/tts/dialogue', async (req: Request, res: Response) => {
    const body = (req.body || {}) as DialogueTtsBody;
    const rawSpeakers = Array.isArray(body.speakers) ? body.speakers : [];
    const rawLines = Array.isArray(body.lines) ? body.lines : [];

    if (rawSpeakers.length !== 2) {
      res.status(400).json({ error: 'Dialogue mode requires exactly 2 speakers.' });
      return;
    }

    const speakers = rawSpeakers.map((s, idx) => ({
      name: typeof s.name === 'string' && s.name.trim() ? s.name.trim() : `Speaker ${idx + 1}`,
      voiceName:
        typeof s.voiceName === 'string' && ALLOWED_VOICES.has(s.voiceName)
          ? s.voiceName
          : idx === 0
            ? 'Puck'
            : 'Kore',
      style: typeof s.style === 'string' ? s.style.trim() : '',
    }));

    if (speakers[0].name.toLowerCase() === speakers[1].name.toLowerCase()) {
      res.status(400).json({ error: 'Please use two distinct speaker names.' });
      return;
    }

    const validLines = rawLines
      .map((l) => ({
        speaker: typeof l.speaker === 'string' ? l.speaker.trim() : '',
        text: typeof l.text === 'string' ? l.text.trim() : '',
      }))
      .filter((l) => l.text.length > 0);

    if (validLines.length === 0) {
      res.status(400).json({ error: 'Please add at least one dialogue line.' });
      return;
    }

    const totalLength = validLines.reduce((acc, l) => acc + l.text.length, 0);
    if (totalLength > 4000) {
      res.status(400).json({ error: 'Combined dialogue script exceeds 4,000 characters.' });
      return;
    }

    const speakerMap = new Map<string, (typeof speakers)[number]>();
    for (const sp of speakers) {
      speakerMap.set(sp.name, sp);
    }

    const parts = validLines.map((line) => {
      const matchedSpeaker = speakerMap.get(line.speaker) || speakers[0];
      const metadata: { speaker: string; style?: string } = {
        speaker: matchedSpeaker.name,
      };
      if (matchedSpeaker.style) {
        metadata.style = matchedSpeaker.style;
      }
      return {
        text: `${matchedSpeaker.name}: ${line.text}`,
        speechMetadata: metadata,
      };
    });

    try {
      const { result: response } = await executeWithFailover((ttsAi) =>
        ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-tts',
          contents: [
            {
              role: 'user',
              parts,
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              multiSpeakerVoiceConfig: {
                speakerVoiceConfigs: speakers.map((sp) => ({
                  speaker: sp.name,
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: sp.voiceName },
                  },
                })),
              },
            },
          },
        })
      );

      const audioBase64 = findInlineAudioBase64(response);
      if (!audioBase64) {
        res.status(502).json({ error: 'No audio data was returned for this dialogue.' });
        return;
      }

      res.json({
        audioBase64,
        mimeType: 'audio/wav',
        model: 'gemini-3.8-flash-tts',
      });
    } catch (err) {
      const errorObj = err as Error & { status?: number };
      const status = errorObj.status && errorObj.status >= 400 ? errorObj.status : 500;
      res.status(status).json({ error: errorObj.message || 'Dialogue generation failed.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Text to Voice BD server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
