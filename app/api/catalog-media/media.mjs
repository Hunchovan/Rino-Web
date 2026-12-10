import { randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export class MediaError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

const types = {
  cover: { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif' },
  epub: { epub: 'application/epub+zip' },
  audio: { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg',
    wav: 'audio/wav', flac: 'audio/flac' },
};
const collections = new Set(['books', 'resumos', 'resumos_rascunhos']);
const contentRoles = new Set([
  'admin', 'administrador', 'manager', 'gestor', 'super_admin', 'super administrador',
  'super-administrador', 'super admin', 'content_manager', 'gestor de conteÃºdo', 'gestor de conteudo',
]);
const aliases = new Map([['monthly', 'mensal'], ['quarterly', 'trimestral'], ['yearly', 'anual'], ['annual', 'anual']]);
const textFields = new Set(['title', 'author', 'image', 'coverImage', 'description', 'genre', 'language', 'publisher',
  'isbn', 'audioNarrator', 'pdfPath', 'pdfUrl', 'epubPath', 'epubUrl', 'filePath', 'fileUrl', 'downloadUrl',
  'bookFile', 'audioPath', 'audioUrl', 'audioFile', 'urlAudio', 'bookTitle', 'bookId', 'idLivro', 'content', 'bookGenre']);
const numberFields = new Set(['pages', 'audioDuration', 'audioDurationSeconds', 'digitalPrice', 'audioPrice', 'physicalPrice', 'stockQuantity',
  'estimatedReadingTime', 'estimatedReadingMinutes', 'precoAvulso']);
const summaryPrivateFields = new Set(['pdfPath', 'pdfUrl', 'epubPath', 'epubUrl', 'filePath', 'fileUrl', 'downloadUrl',
  'bookFile', 'audioPath', 'audioUrl', 'audioFile', 'urlAudio']);
const normalize = value => String(value ?? '').trim().toLowerCase();
const planId = value => aliases.get(normalize(value)) || normalize(value);
const validId = value => typeof value === 'string' && value.length > 0 && value.length <= 512 &&
  value !== '.' && value !== '..' && !value.includes('/');

function fileType(kind, extension) {
  return Object.hasOwn(types, kind) && Object.hasOwn(types[kind], extension) ? types[kind][extension] : null;
}

function active(profile, kind) {
  const end = profile[kind + 'SubscriptionEnd'];
  const flag = 'has' + kind[0].toUpperCase() + kind.slice(1) + 'Subscription';
  return profile[flag] === true && normalize(profile[kind + 'SubscriptionStatus']) === 'active' &&
    (end?.toDate?.() ?? new Date(end || 0)) > new Date();
}

function canOpen(profile, book) {
  if (profile.disabled === true || profile.isActive === false || profile.deletedAt != null ||
    profile.sharingBlocked === true || (profile.status && normalize(profile.status) !== 'active')) return false;
  if (active(profile, 'fullAccess')) return true;
  const values = book.planoIds ?? book.planIds;
  const plans = Array.isArray(values) ? values.map(planId).filter(Boolean) : [];
  return active(profile, 'resumo') && (!plans.length || plans.includes(planId(profile.resumoSubscriptionPlan)));
}

async function getContext(request, db) {
  if (!request.auth) throw new MediaError('unauthenticated', 'Inicia sessÃ£o para continuar.');
  const { bookId, collection = 'books' } = request.data || {};
  if (!validId(bookId) || !collections.has(collection)) throw new MediaError('invalid-argument', 'Registo invÃ¡lido.');
  const uid = request.auth.uid;
  const profile = (await db.collection('Usuarios').doc(uid).get()).data() || {};
  return { uid, profile, collection, book: db.collection(collection).doc(bookId) };
}

function requireEditor(request, profile) {
  if (profile.disabled === true || profile.isActive === false || profile.deletedAt != null ||
    (profile.status && normalize(profile.status) !== 'active') ||
    !(request.auth.token.admin === true || contentRoles.has(normalize(profile.role)) ||
      [true, 'true', 'Full-admin'].includes(profile.permitionFull))) {
    throw new MediaError('permission-denied', 'A conta nÃ£o pode gerir ficheiros.');
  }
}

function validBookChanges(changes, create, collection) {
  const title = collection === 'books' ? changes?.title : changes?.bookTitle;
  if (!changes || typeof changes !== 'object' || Array.isArray(changes) ||
      (create && (typeof title !== 'string' || !title.trim()))) return false;
  return Object.entries(changes).every(([key, value]) => {
    if (collection !== 'books' && summaryPrivateFields.has(key)) return false;
    if (textFields.has(key)) return typeof value === 'string';
    if (numberFields.has(key)) return value === null || (Number.isFinite(value) && value >= 0);
    if (['inStock', 'published', 'hasPdf', 'hasAudio'].includes(key)) return typeof value === 'boolean';
    if (key === 'isLaunch') return value === false;
    return key === 'planoIds' && Array.isArray(value) && value.every(plan => typeof plan === 'string');
  });
}

const isEpub = value => typeof value === 'string' && /^[^?#]*\.epub([?#].*)?$/i.test(value.trim());
const hasCover = data => [data.coverImage, data.image, data.cover, data.imageUrl]
  .some(value => typeof value === 'string' && value.trim());
function isPublic(data) {
  if (data.isDraft === true) return false;
  if (!data.isLaunch) return data.published !== false;
  const date = data.scheduledAt?.toDate?.() ?? new Date(data.scheduledAt || '');
  return date <= new Date();
}

export function catalogMedia({ db, bucket, storage, origin }) {
  const makeCoverUrl = (collection, id, revision) =>
    origin + '/api/catalog-media/catalogCover?' + new URLSearchParams({ collection, id, revision });
  return {
    prepareBookUpload: async request => {
      const { uid, profile, book, collection } = await getContext(request, db);
      requireEditor(request, profile);
      const { kind, extension, size } = request.data;
      const contentType = fileType(kind, extension);
      if (!contentType || !Number.isSafeInteger(size) || size <= 0 || size > 5 * 1024 ** 3) {
        throw new MediaError('invalid-argument', 'Ficheiro invÃ¡lido.');
      }
      const key = `${collection}/${book.id}/${uid}/${kind}-${randomUUID()}.${extension}`;
      const url = await getSignedUrl(storage(), new PutObjectCommand({
        Bucket: bucket(), Key: key, ContentType: contentType, ContentLength: size,
      }), { expiresIn: 900, signableHeaders: new Set(['content-type', 'content-length']) });
      return { url, key, contentType };
    },

    attachBookFiles: async request => {
      const { uid, profile, book, collection } = await getContext(request, db);
      requireEditor(request, profile);
      const { files, changes = {}, create = false } = request.data;
      if (typeof create !== 'boolean' || !validBookChanges(changes, create, collection)) {
        throw new MediaError('invalid-argument', 'Dados do livro invÃ¡lidos.');
      }
      if (!files || typeof files !== 'object' || Array.isArray(files)) {
        throw new MediaError('invalid-argument', 'Ficheiros invÃ¡lidos.');
      }
      const seconds = changes.audioDurationSeconds;
      if (Object.hasOwn(files, 'audio') ? !Number.isSafeInteger(seconds) || seconds <= 0
        : Object.hasOwn(changes, 'audioDurationSeconds')) {
        throw new MediaError('invalid-argument', 'DuraÃ§Ã£o do audiolivro invÃ¡lida.');
      }
      const keys = {};
      const flags = {};
      const prefix = `${collection}/${book.id}/${uid}/`;
      const s3 = Object.keys(files).length ? storage() : null;
      await Promise.all(Object.entries(files).map(async ([kind, key]) => {
        const match = typeof key === 'string' && key.startsWith(prefix) &&
          /^(cover|epub|audio)-[a-f0-9-]{36}\.([a-z0-9]+)$/.exec(key.slice(prefix.length));
        if (!match || match[1] !== kind || !fileType(kind, match[2])) {
          throw new MediaError('invalid-argument', 'ReferÃªncia de ficheiro invÃ¡lida.');
        }
        const object = await s3.send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
        if (object.ContentType !== fileType(kind, match[2]) || !object.ContentLength) {
          throw new MediaError('failed-precondition', 'O envio do ficheiro nÃ£o foi confirmado.');
        }
        keys[kind] = key;
        if (kind === 'cover') {
          flags.coverImage = makeCoverUrl(collection, book.id, key.split('/').at(-1));
          if (collection === 'books') flags.image = flags.coverImage;
          flags.hasUploadedCover = true;
        } else {
          flags[kind === 'epub' ? 'hasUploadedEpub' : 'hasUploadedAudio'] = true;
          if (kind === 'audio') flags.audioDuration = Math.ceil(seconds / 60);
          if (collection !== 'books') {
            flags[kind === 'epub' ? 'hasPdf' : 'hasAudio'] = true;
            keys[kind === 'epub' ? 'pdfKey' : 'audioKey'] = key;
          }
        }
      }));
      const privateRef = book.collection('private').doc('files');
      await db.runTransaction(async transaction => {
        const [previous, existingFiles] = await Promise.all([transaction.get(book), transaction.get(privateRef)]);
        const before = previous.data() || {};
        const metadata = { ...changes, ...flags, updatedAt: FieldValue.serverTimestamp() };
        if (collection === 'resumos_rascunhos') Object.assign(metadata, { isDraft: true, published: false });
        else if (create) metadata.published = changes.published === true;
        const after = { ...before, ...metadata };
        if (after.published !== false && after.isDraft !== true &&
            (create || before.published === false || changes.published === true)) {
          const epub = keys.epub || existingFiles.get('epub') || existingFiles.get('pdfKey') ||
            (collection === 'books' && (after.pdfPath || after.epubPath || after.epubUrl || after.pdfUrl ||
              after.filePath || after.fileUrl || after.downloadUrl || after.bookFile));
          if (!hasCover(after) || !isEpub(epub)) {
            throw new MediaError('failed-precondition', 'Uma capa e um EPUB sÃ£o obrigatÃ³rios para publicar.', 'publication-files');
          }
        }
        if (create) transaction.create(book, { ...metadata, createdAt: FieldValue.serverTimestamp() });
        else transaction.update(book, metadata);
        if (Object.keys(keys).length) transaction.set(privateRef, keys, { merge: true });
      });
      return { attached: true };
    },

    getBookMedia: async request => {
      const { profile, book, collection } = await getContext(request, db);
      const { kind } = request.data;
      if (!Object.hasOwn(types, kind)) throw new MediaError('invalid-argument', 'Tipo de ficheiro invÃ¡lido.');
      const document = await book.get();
      if (kind === 'cover') requireEditor(request, profile);
      else if (collection === 'resumos_rascunhos' || !document.exists ||
          !isPublic(document.data()) || !canOpen(profile, document.data())) {
        throw new MediaError('permission-denied', 'O teu plano nÃ£o dÃ¡ acesso a este livro.');
      }
      const files = await book.collection('private').doc('files').get();
      const key = files.get(kind);
      if (typeof key !== 'string' || !key.startsWith(`${collection}/${book.id}/`)) {
        throw new MediaError('not-found', 'Ficheiro indisponÃ­vel.');
      }
      const url = await getSignedUrl(storage(), new GetObjectCommand({ Bucket: bucket(), Key: key }), { expiresIn: 3600 });
      return { url };
    },

    catalogCover: async request => {
      const query = new URL(request.url).searchParams;
      const collection = query.get('collection');
      const id = query.get('id');
      if (!['GET', 'HEAD'].includes(request.method) || !['books', 'resumos'].includes(collection) || !validId(id)) {
        return new Response(null, { status: 404 });
      }
      const ref = db.collection(collection).doc(id);
      const [doc, files] = await Promise.all([ref.get(), ref.collection('private').doc('files').get()]);
      const key = files.get('cover');
      if (!doc.exists || !isPublic(doc.data()) || typeof key !== 'string' || !key.startsWith(`${collection}/${id}/`)) {
        return new Response(null, { status: 404 });
      }
      const Command = request.method === 'HEAD' ? HeadObjectCommand : GetObjectCommand;
      const url = await getSignedUrl(storage(), new Command({ Bucket: bucket(), Key: key }), { expiresIn: 900 });
      return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'public, max-age=120' } });
    },
  };
}
