export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_PDF_PAGES = 10;

export function isSupportedDocumentFile(file) {
  if (!file) return false;
  return file.type === 'application/pdf'
    || ['image/png', 'image/jpeg'].includes(file.type)
    || /\.(pdf|png|jpe?g)$/i.test(String(file.name ?? ''));
}

export function validateDocumentFile(file) {
  if (!file || !isSupportedDocumentFile(file)) {
    throw new Error('Choose a PDF, PNG, or JPEG fictional sample policy document.');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('The local checker supports files up to 5 MB.');
  }
}
