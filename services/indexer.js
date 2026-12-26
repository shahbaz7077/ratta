const cloudinary = require("../config/cloudinary");
const Chunk = require("../models/chunk");
const Material = require("../models/Material");
const { extractText, embed } = require("./gemini");

function chunkText(text, size = 900, overlap = 150) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];

  const chunks = [];
  for (let i = 0; i < clean.length; i += size - overlap) {
    chunks.push(clean.slice(i, i + size));
    if (i + size >= clean.length) break;
  }
  return chunks;
}

async function downloadFile(material) {
  let res = await fetch(material.fileUrl);

  // Cloudinary PDF delivery block ho to signed download link use karo
  if (res.status === 401 || res.status === 403) {
    const url = cloudinary.utils.private_download_url(material.publicId, material.format, {
      resource_type: material.resourceType || "image",
      type: "upload",
    });
    res = await fetch(url);
  }

  if (!res.ok) throw new Error("File download failed: " + res.status);
  return Buffer.from(await res.arrayBuffer());
}

function mimeOf(format) {
  if (format === "pdf") return "application/pdf";
  return `image/${format === "jpg" ? "jpeg" : format}`;
}

async function indexMaterial(id, buffer, mimeType) {
  const material = await Material.findById(id);
  if (!material) return; // delete ho chuka hai

  try {
    const file = buffer || (await downloadFile(material));
    const text = await extractText(file, mimeType || mimeOf(material.format));
    const chunks = chunkText(text);
    if (!chunks.length) throw new Error("No text found in file");

    const vectors = await embed(chunks, "RETRIEVAL_DOCUMENT");

    // indexing ke dauran delete ho gaya ho
    if (!(await Material.exists({ _id: id }))) return;

    await Chunk.deleteMany({ materialId: id });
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
    await Material.findByIdAndUpdate(id, { indexStatus: "done", indexError: "" });
    console.log("Indexed: " + material.title);
  } catch (err) {
    console.error(`INDEXING ERROR (${material.title}):`, err.message);
    await Material.findByIdAndUpdate(id, { indexStatus: "failed", indexError: err.message });
  }
}

// ek waqt mein sirf ek file, taake free quota khatam na ho
let queue = Promise.resolve();
const waiting = new Set();

function enqueue(id, buffer, mimeType) {
  const key = String(id);
  if (waiting.has(key)) return;
  waiting.add(key);

  queue = queue
    .then(() => indexMaterial(id, buffer, mimeType))
    .catch((err) => console.error("INDEXING ERROR:", err.message))
    .finally(() => waiting.delete(key));
}

const isQueued = (id) => waiting.has(String(id));

module.exports = { enqueue, isQueued };