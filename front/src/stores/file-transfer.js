const RETRIES = 3;

async function hashChunk(blob) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('La reprise des envois nécessite HTTPS ou localhost.');
  }
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function retryable(error) {
  return !error.response || error.response.status >= 500 || error.response.status === 409;
}

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function transferFile(store, diskPath, basePath, file, onProgress, onNotice) {
  const relativePath = file.webkitRelativePath || file.name;
  const folders = relativePath.split('/').slice(0, -1);
  const filePath = [basePath, ...folders].filter(Boolean).join('/');
  const key = `personalcloud-upload:${JSON.stringify([import.meta.env.VITE_BACK_URL, diskPath, filePath, file.name, file.size])}`;
  let id = localStorage.getItem(key);
  let status;
  if (id) {
    try {
      status = await store.getUpload(diskPath, filePath, id);
    } catch (error) {
      if (error.response?.status === 404) {
        localStorage.removeItem(key);
        throw new Error('Le transfert précédent est introuvable. Sélectionnez à nouveau ce fichier pour recommencer.');
      }
      throw error;
    }
  } else {
    status = await store.startUpload(diskPath, filePath, file);
    id = status.id;
    localStorage.setItem(key, id);
  }
  if (status.name !== file.name || status.size !== file.size || !Number.isSafeInteger(status.chunkSize) || status.chunkSize <= 0 ||
      !Array.isArray(status.hashes) || status.offset < 0 || status.offset > file.size) {
    throw new Error('Les informations du transfert ne correspondent pas au fichier sélectionné.');
  }

  let verified = 0;
  let different = false;
  for (const expected of status.hashes) {
    const end = Math.min(file.size, verified + status.chunkSize);
    if (verified >= status.offset || end > status.offset) {
      throw new Error('L’état du transfert est incohérent sur le serveur.');
    }
    if (await hashChunk(file.slice(verified, end)) !== expected) {
      different = true;
      break;
    }
    verified = end;
  }
  if (different) {
    onNotice(`Le contenu de ${file.name} a changé : un nouvel envoi commence sans écraser le précédent.`);
    status = await store.startUpload(diskPath, filePath, file);
    id = status.id;
    localStorage.setItem(key, id);
  } else if (verified !== status.offset) {
    throw new Error('L’état du transfert est incohérent sur le serveur.');
  }
  onProgress(status.offset);
  if (status.completed) {
    localStorage.removeItem(key);
    return status;
  }

  while (status.offset < file.size) {
    const offset = status.offset;
    const chunk = file.slice(offset, Math.min(file.size, offset + status.chunkSize));
    const hash = await hashChunk(chunk);
    let sent = false;
    for (let attempt = 0; attempt < RETRIES && !sent; attempt++) {
      try {
        const result = await store.uploadChunk(diskPath, filePath, id, offset, chunk,
          event => onProgress(offset + Math.min(chunk.size, event.loaded)));
        if (result.offset !== offset + chunk.size || result.hash !== hash) {
          throw new Error('Le bloc reçu par le serveur ne correspond pas au fichier.');
        }
        status.offset = result.offset;
        sent = true;
      } catch (error) {
        if (!retryable(error)) throw error;
        const remote = await store.getUpload(diskPath, filePath, id);
        if (remote.offset === offset + chunk.size && remote.hashes.at(-1) === hash) {
          status = remote;
          sent = true;
        } else if (remote.offset !== offset) {
          throw new Error('Le contenu du transfert sur le serveur ne correspond pas au fichier.');
        } else if (attempt === RETRIES - 1) {
          throw error;
        } else {
          await delay(500 * (attempt + 1));
        }
      }
    }
    onProgress(status.offset);
  }

  let result;
  try {
    result = await store.completeUpload(diskPath, filePath, id);
  } catch (error) {
    if (!retryable(error)) throw error;
    const remote = await store.getUpload(diskPath, filePath, id);
    if (!remote.completed) throw error;
    result = remote;
  }
  localStorage.removeItem(key);
  return result;
}
