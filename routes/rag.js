const router = require("express").Router();
const mongoose = require("mongoose");
const Chunk = require("../models/chunk");
const { embed, answer } = require("../services/gemini");

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

// POST /api/rag/ask  { question, materialId }
router.post("/ask", async (req, res) => {
  try {
    const { question, materialId } = req.body;

    if (!question?.trim()) {
      return res.status(400).json({ message: "Question is required" });
    }
    if (!mongoose.isValidObjectId(materialId)) {
      return res.status(400).json({ message: "Pehle document select karo" });
    }

    const chunks = await Chunk.find({ materialId })
      .select("title text embedding")
      .lean();

    if (!chunks.length) {
      return res.status(404).json({
        message: "Is document ka text abhi index nahi hua. Thodi der baad try karo.",
      });
    }

    const [qVec] = await embed([question], "RETRIEVAL_QUERY");

    const top = chunks
      .map((c) => ({ ...c, score: cosine(qVec, c.embedding) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    const reply = await answer(question, top);
    res.json({ answer: reply });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;