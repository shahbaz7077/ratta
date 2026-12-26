const KEY = process.env.GEMINI_API_KEY;
const BASE = "https://generativelanguage.googleapis.com/v1beta";
const EMBED_MODEL = process.env.GEMINI_EMBED_MODEL || "gemini-embedding-001";
const CHAT_MODEL = process.env.GEMINI_CHAT_MODEL || "gemini-2.5-flash";
async function call(path, body, timeoutMs = 60000, retries = 2) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${BASE}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": KEY },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const data = await res.json();
      if (res.ok) return data;

      const msg = data.error?.message || `Gemini error ${res.status}`;
      if (res.status !== 429 && res.status < 500) {
        const e = new Error(msg);
        e.fatal = true; // galat key/request: retry ka faida nahi
        throw e;
      }
      lastErr = new Error(msg);
    } catch (err) {
      if (err.fatal) throw err;
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
  }
  throw lastErr;
}

const textOf = (data) =>
  data.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "";

// PDF ya image se text nikalna (OCR bhi)
async function extractText(buffer, mimeType) {
  const data = await call(`models/${CHAT_MODEL}:generateContent`, {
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
  });
  return textOf(data);
}

// taskType: "RETRIEVAL_DOCUMENT" (chunks) ya "RETRIEVAL_QUERY" (sawal)
async function embed(texts, taskType) {
  const out = [];
  for (let i = 0; i < texts.length; i += 100) {
    const batch = texts.slice(i, i + 100);
    const data = await call(`models/${EMBED_MODEL}:batchEmbedContents`, {
      requests: batch.map((t) => ({
        model: `models/${EMBED_MODEL}`,
        content: { parts: [{ text: t }] },
        taskType,
        outputDimensionality: 768,
      })),
    });
    out.push(...data.embeddings.map((e) => e.values));
  }
  return out;
}

async function answer(question, top) {
  const context = top
    .map((c, i) => `[${i + 1}] (${c.title})\n${c.text}`)
    .join("\n\n");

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