const BASE = "https://generativelanguage.googleapis.com/v1beta";
const EMBED_MODEL = process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";
const CHAT_MODEL = process.env.GEMINI_CHAT_MODEL || "gemini-3.5-flash-lite";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function call(path, body, { timeoutMs = 60000, retries = 2, waitMs = 3000 } = {}) {
  let lastErr;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${BASE}/${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": process.env.GEMINI_API_KEY,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return data;

      lastErr = new Error(`Gemini ${res.status}: ${data.error?.message || "request failed"}`);
      // galat key, model ya request: retry ka faida nahi
      lastErr.fatal = res.status !== 429 && res.status < 500;
    } catch (err) {
      lastErr = err;
    }

    if (lastErr.fatal || attempt === retries) break;
    await sleep(waitMs * (attempt + 1));
  }

  throw lastErr;
}

const textOf = (data) =>
  data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";

// PDF ya image se text nikalna (OCR bhi)
async function extractText(buffer, mimeType) {
  const data = await call(
    `models/${CHAT_MODEL}:generateContent`,
    {
      contents: [
        {
          parts: [
            { inlineData: { mimeType, data: buffer.toString("base64") } },
            {
              text: "Extract all readable text from this document. Keep headings, questions and numbering. Output only the text.",
            },
          ],
        },
      ],
      generationConfig: { maxOutputTokens: 65536 },
    },
    { timeoutMs: 280000, retries: 3, waitMs: 30000 }
  );

  if (data.candidates?.[0]?.finishReason === "MAX_TOKENS") {
    console.warn("File bohat bari hai: sirf shuru ka text index hoga");
  }
  return textOf(data);
}

// taskType: "RETRIEVAL_DOCUMENT" (chunks) ya "RETRIEVAL_QUERY" (sawal)
async function embed(texts, taskType) {
  const isQuery = taskType === "RETRIEVAL_QUERY";
  const options = isQuery
    ? { timeoutMs: 30000, retries: 2, waitMs: 3000 }
    : { timeoutMs: 60000, retries: 4, waitMs: 30000 };

  const out = [];
  for (let i = 0; i < texts.length; i += 50) {
    const batch = texts.slice(i, i + 50);
    const data = await call(
      `models/${EMBED_MODEL}:batchEmbedContents`,
      {
        requests: batch.map((text) => ({
          model: `models/${EMBED_MODEL}`,
          content: { parts: [{ text }] },
          taskType,
          outputDimensionality: 768,
        })),
      },
      options
    );
    out.push(...data.embeddings.map((e) => e.values));
  }
  return out;
}

async function answer(question, top) {
  const context = top.map((c, i) => `[${i + 1}] (${c.title})\n${c.text}`).join("\n\n");

  const prompt = `You are a study assistant. Answer ONLY from the context below.
If the answer is not in the context, say you could not find it in the uploaded materials.
Reply in the same language as the question (Roman Urdu or English).

Context:
${context}

Question: ${question}`;

  const data = await call(`models/${CHAT_MODEL}:generateContent`, {
    contents: [{ parts: [{ text: prompt }] }],
  });
  return textOf(data) || "No answer";
}

module.exports = { extractText, embed, answer };