import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type, type GenerateContentParameters } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3323);
const MODEL_NAME = 'gemini-4-hydrogen';

const VALID_CATEGORIES = [
  'Produce',
  'Dairy & Eggs',
  'Pantry & Grains',
  'Proteins',
  'Beverages',
  'Household',
] as const;

const VALID_LOCATIONS = ['Pantry', 'Fridge', 'Freezer', 'Household'] as const;
const VALID_CYCLES = ['weekly', 'monthly'] as const;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw Object.assign(
      new Error('Gemini API key is not configured on the server. Add GEMINI_API_KEY to the server environment.'),
      { status: 503, code: 'AI_KEY_MISSING' }
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const AI_RETRY_ATTEMPTS = 3;
const AI_RETRY_BASE_DELAY_MS = 1500;
// A quota window longer than this is not a short spike: retrying cannot outlast it.
const AI_RETRY_MAX_DELAY_MS = 60_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function errorText(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err instanceof Error && typeof err.message === 'string') return err.message;
  return '';
}

function upstreamStatus(err: unknown): number | undefined {
  if (typeof err !== 'object' || err === null || !('status' in err)) return undefined;
  const status = Number((err as { status?: unknown }).status);
  return Number.isFinite(status) ? status : undefined;
}

// Gemini's 429 carries a reset hint, e.g. `"retryDelay": "20h48m58.9s"` or `Please retry in 20h48m59.1s`.
const RETRY_HINT =
  /(?:retryDelay"?\s*[:=]\s*"?|retry in\s+)((?:\d+\s*h)?\s*(?:\d+\s*m)?\s*(?:\d+(?:\.\d+)?\s*s))/i;

function parseRetryDelayMs(err: unknown): number | undefined {
  const raw = RETRY_HINT.exec(errorText(err))?.[1]?.trim();
  if (!raw) return undefined;
  const hours = Number(/(\d+)\s*h/i.exec(raw)?.[1] ?? 0);
  const minutes = Number(/(\d+)\s*m/i.exec(raw)?.[1] ?? 0);
  const seconds = Number(/(\d+(?:\.\d+)?)\s*s/i.exec(raw)?.[1] ?? 0);
  const totalMs = (hours * 3600 + minutes * 60 + seconds) * 1000;
  return totalMs > 0 ? totalMs : undefined;
}

function formatDelay(ms: number): string {
  const totalMinutes = Math.max(1, Math.round(ms / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

// A 429 whose reset is hours away is an exhausted daily quota, not a brief spike: short retries
// and a few seconds of backoff cannot succeed, so skip them and surface it straight away.
function isDailyQuotaExhaustion(err: unknown): boolean {
  if (upstreamStatus(err) !== 429) return false;
  const text = errorText(err);
  if (/per[\s_-]?day|daily/i.test(text)) return true;
  const delay = parseRetryDelayMs(err);
  return delay !== undefined && delay > AI_RETRY_MAX_DELAY_MS;
}

function isTransientUpstreamError(err: unknown): boolean {
  const status = upstreamStatus(err);
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function isConfigError(err: unknown): boolean {
  return (
    typeof err === 'object' && err !== null && (err as { code?: string }).code === 'AI_KEY_MISSING'
  );
}

// Gemini's own errors arrive as long JSON blobs. Show one short sentence in the UI instead.
function describeAiError(err: unknown, status: number): string {
  const text = errorText(err).trim();
  if (isConfigError(err)) return text;

  // Errors raised by this server (bad input, unparseable model output) already read well.
  if (upstreamStatus(err) === undefined) {
    return text || 'Unexpected error while contacting Gemini.';
  }

  if (status === 429) {
    if (isDailyQuotaExhaustion(err)) {
      const delay = parseRetryDelayMs(err);
      const reset = delay ? ` It resets in about ${formatDelay(delay)}.` : '';
      return `Gemini's free daily quota for this API key is used up.${reset}`;
    }
    return 'Gemini is rate-limiting requests right now. Please try again in a moment.';
  }
  if (status >= 500) {
    return 'Gemini is temporarily overloaded. Please try again in a moment.';
  }
  if (status === 401 || status === 403) {
    return 'Gemini rejected the API key. Check GEMINI_API_KEY on the server.';
  }
  if (status === 400) {
    return 'Gemini could not process that request. Please adjust the input and try again.';
  }
  return 'Something went wrong while contacting Gemini. Please try again.';
}

function handleApiError(res: Response, err: unknown) {
  console.error('[AI API Error]', err);
  const upstream = upstreamStatus(err);
  const status = upstream !== undefined && upstream >= 400 && upstream < 600 ? upstream : 500;
  res.status(status).json({ error: describeAiError(err, status) });
}

// Gemini occasionally answers 503 ("high demand") or a short 429 window for a few seconds.
// Retry a small, bounded number of times so a brief spike does not surface as a UI error.
async function generateWithRetry(ai: GoogleGenAI, params: GenerateContentParameters) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      if (isDailyQuotaExhaustion(err)) {
        console.warn('[AI API] Gemini reported an exhausted daily quota; skipping retries.');
        throw err;
      }
      if (attempt >= AI_RETRY_ATTEMPTS || !isTransientUpstreamError(err)) {
        throw err;
      }
      const delay = AI_RETRY_BASE_DELAY_MS * 2 ** (attempt - 1) + Math.floor(Math.random() * 250);
      console.warn(
        `[AI API] Gemini answered ${upstreamStatus(err)} on attempt ${attempt}/${AI_RETRY_ATTEMPTS}; retrying in ${delay}ms`
      );
      await sleep(delay);
    }
  }
}

function parseJsonResponse<T>(rawText: string | undefined, fallbackError: string): T {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) {
    throw new Error(fallbackError);
  }
  return JSON.parse(trimmed) as T;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));
  app.use('/api', (_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (_req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  // 1. Single Item Auto-Categorization
  app.post('/api/ai/categorize', async (req: Request, res: Response) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      if (!name || name.length > 140) {
        res.status(400).json({ error: 'Please provide a valid item name (1-140 characters).' });
        return;
      }

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: `Categorize this grocery/household item accurately: "${name}"`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            `You are a kitchen grocery categorization engine. Classify the given item into one exact category from [${VALID_CATEGORIES.join(', ')}], one storage location from [${VALID_LOCATIONS.join(', ')}], a common short unit (pcs, kg, g, L, ml, pack, box, bottle, bag, bunch, dozen, can, jar, roll), a typical restock cycle ("weekly" for fresh perishables/produce/dairy/bread or "monthly" for pantry dry goods/oil/spices/household cleaners), a sensible minimum par quantity (integer >= 1), and a clean title-cased name.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              cleanName: { type: Type.STRING },
              category: { type: Type.STRING, enum: [...VALID_CATEGORIES] },
              location: { type: Type.STRING, enum: [...VALID_LOCATIONS] },
              unit: { type: Type.STRING },
              cycle: { type: Type.STRING, enum: [...VALID_CYCLES] },
              suggestedMinQty: { type: Type.INTEGER },
              reason: { type: Type.STRING },
            },
            required: ['cleanName', 'category', 'location', 'unit', 'cycle', 'suggestedMinQty'],
          },
        },
      });

      const data = parseJsonResponse(response.text, 'Could not categorize this item.');
      res.json(data);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 2. Batch Auto-Categorization for Existing Items
  app.post('/api/ai/categorize-batch', async (req: Request, res: Response) => {
    try {
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      if (items.length === 0 || items.length > 80) {
        res.status(400).json({ error: 'Provide between 1 and 80 items to categorize.' });
        return;
      }

      const cleanList = items
        .map((it: { id?: unknown; name?: unknown; currentCategory?: unknown }) => ({
          id: typeof it.id === 'string' ? it.id : '',
          name: typeof it.name === 'string' ? it.name.trim() : '',
          currentCategory: typeof it.currentCategory === 'string' ? it.currentCategory : '',
        }))
        .filter((it: { id: string; name: string }) => it.id && it.name);

      if (cleanList.length === 0) {
        res.status(400).json({ error: 'No valid items found in request.' });
        return;
      }

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: `Review and assign the best aisle category, storage location, and restock cycle for each item:\n${JSON.stringify(cleanList)}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            `Return one structured suggestion per input item using the exact input id. Category must be one of [${VALID_CATEGORIES.join(', ')}]. Location must be one of [${VALID_LOCATIONS.join(', ')}]. Cycle must be "weekly" or "monthly".`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    name: { type: Type.STRING },
                    category: { type: Type.STRING, enum: [...VALID_CATEGORIES] },
                    location: { type: Type.STRING, enum: [...VALID_LOCATIONS] },
                    cycle: { type: Type.STRING, enum: [...VALID_CYCLES] },
                  },
                  required: ['id', 'name', 'category', 'location', 'cycle'],
                },
              },
            },
            required: ['suggestions'],
          },
        },
      });

      const data = parseJsonResponse(response.text, 'Could not categorize items.');
      res.json(data);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 3. Natural-Language Grocery List Parser
  app.post('/api/ai/parse-list', async (req: Request, res: Response) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const defaultCycle = req.body?.defaultCycle === 'monthly' ? 'monthly' : 'weekly';
      if (!text || text.length > 3000) {
        res.status(400).json({ error: 'Please enter a grocery note between 1 and 3000 characters.' });
        return;
      }

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: `Default cycle if unspecified: "${defaultCycle}".\nParse this natural-language grocery note into structured items:\n${text}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            `Extract every grocery or household item mentioned in the user's text. Assign exact category from [${VALID_CATEGORIES.join(', ')}], storage location from [${VALID_LOCATIONS.join(', ')}], numeric quantity (>= 1), concise unit (pcs, kg, g, L, ml, pack, box, bottle, bag, bunch, dozen, can, jar, roll), cycle ("weekly" or "monthly" — respect any explicit mention like "next month" or "monthly", else use the default cycle or perishability), isStaple boolean, and optional short notes.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    category: { type: Type.STRING, enum: [...VALID_CATEGORIES] },
                    location: { type: Type.STRING, enum: [...VALID_LOCATIONS] },
                    quantity: { type: Type.NUMBER },
                    unit: { type: Type.STRING },
                    cycle: { type: Type.STRING, enum: [...VALID_CYCLES] },
                    isStaple: { type: Type.BOOLEAN },
                    notes: { type: Type.STRING },
                  },
                  required: ['name', 'category', 'location', 'quantity', 'unit', 'cycle', 'isStaple'],
                },
              },
            },
            required: ['items'],
          },
        },
      });

      const data = parseJsonResponse(response.text, 'Could not parse items from your note.');
      res.json(data);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 4. Receipt & Pantry Photo Scanner (Multimodal)
  app.post('/api/ai/scan-photo', async (req: Request, res: Response) => {
    try {
      const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : 'image/jpeg';
      const scanMode = req.body?.scanMode === 'pantry' ? 'pantry' : 'receipt';

      if (!imageBase64 || !mimeType.startsWith('image/')) {
        res.status(400).json({ error: 'Please upload a valid image file (JPG, PNG, or WebP).' });
        return;
      }

      const ai = getAiClient();
      const prompt =
        scanMode === 'receipt'
          ? 'Read this grocery store receipt carefully and extract all purchased food/household items with quantities, sensible units, categories, and storage locations. Ignore taxes, totals, store addresses, and loyalty points.'
          : 'Inspect this photo of a fridge, pantry, or kitchen shelf and identify all visible grocery/household items, estimating current visible quantity, sensible unit, category, storage location, and whether stock looks low.';

      const response = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            `Extract grocery/household items from the image into clean JSON. Category must be one of [${VALID_CATEGORIES.join(', ')}]. Location must be one of [${VALID_LOCATIONS.join(', ')}]. Cycle must be "weekly" or "monthly". Provide a short 1-sentence summary of what was scanned.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    category: { type: Type.STRING, enum: [...VALID_CATEGORIES] },
                    location: { type: Type.STRING, enum: [...VALID_LOCATIONS] },
                    quantity: { type: Type.NUMBER },
                    unit: { type: Type.STRING },
                    cycle: { type: Type.STRING, enum: [...VALID_CYCLES] },
                    looksLow: { type: Type.BOOLEAN },
                  },
                  required: ['name', 'category', 'location', 'quantity', 'unit', 'cycle'],
                },
              },
            },
            required: ['summary', 'items'],
          },
        },
      });

      const data = parseJsonResponse(response.text, 'Could not detect grocery items from this image.');
      res.json(data);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 5. Cook-With-What-You-Have Meal Ideas
  app.post('/api/ai/meal-ideas', async (req: Request, res: Response) => {
    try {
      const inventory = Array.isArray(req.body?.inventory) ? req.body.inventory : [];
      const preference = typeof req.body?.preference === 'string' ? req.body.preference.trim() : '';

      if (inventory.length === 0) {
        res.status(400).json({ error: 'Add at least one item with stock > 0 in Home Inventory first.' });
        return;
      }

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: `Available Home Inventory:\n${JSON.stringify(inventory)}\n${
          preference ? `User meal preference: ${preference}` : 'Suggest quick, everyday home meals.'
        }`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            `Suggest 4 practical, appetizing everyday meals using primarily what is currently in the user's Home Inventory. For each meal, list which inventory ingredients it uses, any optional missing ingredients (0 to 3 max, each with category from [${VALID_CATEGORIES.join(', ')}], quantity, and unit), prep time in minutes, and a concise 1-2 sentence cooking summary.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              meals: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    prepMinutes: { type: Type.INTEGER },
                    summary: { type: Type.STRING },
                    usesFromInventory: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    missingIngredients: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          name: { type: Type.STRING },
                          quantity: { type: Type.NUMBER },
                          unit: { type: Type.STRING },
                          category: { type: Type.STRING, enum: [...VALID_CATEGORIES] },
                        },
                        required: ['name', 'quantity', 'unit', 'category'],
                      },
                    },
                  },
                  required: ['title', 'prepMinutes', 'summary', 'usesFromInventory', 'missingIngredients'],
                },
              },
            },
            required: ['meals'],
          },
        },
      });

      const data = parseJsonResponse(response.text, 'Could not generate meal ideas.');
      res.json(data);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 6. Smart Restock Predictions (from Inventory + Verification History)
  app.post('/api/ai/restock-insights', async (req: Request, res: Response) => {
    try {
      const inventory = Array.isArray(req.body?.inventory) ? req.body.inventory : [];
      const groceryItems = Array.isArray(req.body?.groceryItems) ? req.body.groceryItems : [];
      const historyLogs = Array.isArray(req.body?.historyLogs) ? req.body.historyLogs : [];

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: JSON.stringify({
          inventory,
          activeGroceryList: groceryItems,
          recentVerificationHistory: historyLogs.slice(0, 6),
        }),
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            `Analyze the household's home inventory, active grocery checklist, and past verification logs. Suggest up to 6 smart restock items that are either running low/out and missing from the active checklist, frequently verified in past cycles, or sensible essentials missing from the household's rhythm. Do not duplicate items already unchecked on the activeGroceryList. Return concise reasoning per suggestion.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING },
              recommendations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    category: { type: Type.STRING, enum: [...VALID_CATEGORIES] },
                    quantity: { type: Type.NUMBER },
                    unit: { type: Type.STRING },
                    cycle: { type: Type.STRING, enum: [...VALID_CYCLES] },
                    reason: { type: Type.STRING },
                  },
                  required: ['name', 'category', 'quantity', 'unit', 'cycle', 'reason'],
                },
              },
            },
            required: ['headline', 'recommendations'],
          },
        },
      });

      const data = parseJsonResponse(response.text, 'Could not compute restock suggestions.');
      res.json(data);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // 7. Recipe-to-Grocery Diff against Home Inventory
  app.post('/api/ai/recipe-diff', async (req: Request, res: Response) => {
    try {
      const recipeText = typeof req.body?.recipeText === 'string' ? req.body.recipeText.trim() : '';
      const inventory = Array.isArray(req.body?.inventory) ? req.body.inventory : [];

      if (!recipeText || recipeText.length > 5000) {
        res.status(400).json({ error: 'Please paste a recipe or ingredient list (up to 5000 characters).' });
        return;
      }

      const ai = getAiClient();
      const response = await generateWithRetry(ai, {
        model: MODEL_NAME,
        contents: `Current Home Inventory:\n${JSON.stringify(inventory)}\n\nRecipe / Ingredients to cook:\n${recipeText}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            `Compare the pasted recipe ingredients against the user's Current Home Inventory. Separate them into "alreadyInStock" (items the user already has enough of) and "missingToBuy" (items the user needs to purchase, with exact category from [${VALID_CATEGORIES.join(', ')}], quantity >= 1, and concise unit).`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recipeTitle: { type: Type.STRING },
              alreadyInStock: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              missingToBuy: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    quantity: { type: Type.NUMBER },
                    unit: { type: Type.STRING },
                    category: { type: Type.STRING, enum: [...VALID_CATEGORIES] },
                    notes: { type: Type.STRING },
                  },
                  required: ['name', 'quantity', 'unit', 'category'],
                },
              },
            },
            required: ['recipeTitle', 'alreadyInStock', 'missingToBuy'],
          },
        },
      });

      const data = parseJsonResponse(response.text, 'Could not analyze recipe ingredients.');
      res.json(data);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  // Mount Vite middleware in development or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Grocery App server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Grocery App server:', err);
  process.exit(1);
});
