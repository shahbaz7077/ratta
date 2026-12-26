const Chunk = require("../models/chunk");
const Material = require("../models/Material");
const { extractText, embed } = require("./gemini");

function chunkText(text, size = 900, overlap = 150) {
  const clean = text.replace(/\s+/g, " ").trim();
  const chunks = [];
  for (let i = 0; i < clean.length; i += size - overlap) {
    chunks.push(clean.slice(i, i + size));
    if (i + size >= clean.length) break;
  }
  return chunks;
}



async function indexMaterial(material, buffer, mimeType) {
  try {
    const text = await extractText(buffer, mimeType);
    const chunks = chunkText(text);
    if (!chunks.length) throw new Error("No text found in file");

    const vectors = await embed(chunks, "RETRIEVAL_DOCUMENT");
    await Chunk.insertMany(
      chunks.map((t, i) => ({
        materialId: material._id,
        title: material.title,
        semester: material.semester,
        idx: i,
        text: t,
        embedding: vectors[i],
      }))
    );
    await Material.findByIdAndUpdate(material._id, { indexStatus: "done" });
  } catch (err) {
    console.error("INDEXING ERROR:", err);
    await Material.findByIdAndUpdate(material._id, { indexStatus: "failed" });
  }
}

module.exports = { indexMaterial };