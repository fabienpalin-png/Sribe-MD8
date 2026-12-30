// ScribeMD 8 - verrouillage des medias references dans un document.

export function mediaRefsInMarkdown(markdown) {
  const images = [];
  const files = [];
  const text = String(markdown || '');
  let match;
  const imageRe = /img:([A-Za-z0-9_-]+)/g;
  while ((match = imageRe.exec(text)) !== null) {
    if (images.indexOf(match[1]) === -1) images.push(match[1]);
  }
  const fileRe = /file:([A-Za-z0-9_-]+)/g;
  while ((match = fileRe.exec(text)) !== null) {
    if (files.indexOf(match[1]) === -1) files.push(match[1]);
  }
  return { images: images, files: files };
}

export function collectMediaReferences(docs) {
  const images = {};
  const files = {};
  (docs || []).forEach(function (doc) {
    if (!doc || doc.deletedAt != null) return;
    const title = doc.title || 'Sans titre';
    const refs = mediaRefsInMarkdown(doc.markdown);
    refs.images.forEach(function (id) { (images[id] = images[id] || []).push(title); });
    refs.files.forEach(function (id) { (files[id] = files[id] || []).push(title); });
  });
  return { images: images, files: files };
}

export function mediaLockedBy(kind, id, refs) {
  if (!refs || !id) return [];
  const table = kind === 'file' ? refs.files : refs.images;
  return table && table[id] ? table[id].slice() : [];
}
