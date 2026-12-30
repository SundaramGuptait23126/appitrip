import zlib from 'node:zlib';

const DEFAULT_THRESHOLD_BYTES = 512;
const COMPRESSIBLE_CONTENT_TYPE = /^(application\/json|text\/|application\/javascript)/i;

function pickEncoding(acceptEncoding = '') {
  const header = String(acceptEncoding).toLowerCase();
  if (header.includes('br')) return 'br';
  if (header.includes('gzip')) return 'gzip';
  return null;
}

/** Express middleware compressing eligible JSON/text responses using Brotli (`br`) or Gzip. */
export function compressionMiddleware({ threshold = DEFAULT_THRESHOLD_BYTES } = {}) {
  return (req, res, next) => {
    if (req.method === 'HEAD') return next();
    const encoding = pickEncoding(req.headers['accept-encoding']);
    if (!encoding) return next();

    const originalEnd = res.end.bind(res);
    const originalWrite = res.write.bind(res);
    const originalJson = res.json.bind(res);
    let handled = false;

    const sendCompressedBuffer = (buffer) => {
      if (res.headersSent || handled) return;
      handled = true;

      const onDone = (err, compressed) => {
        if (err || !compressed || compressed.length >= buffer.length) {
          originalEnd(buffer);
          return;
        }
        res.removeHeader('Content-Length');
        res.setHeader('Content-Encoding', encoding);
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Length', compressed.length);
        originalEnd(compressed);
      };

      if (encoding === 'br') {
        zlib.brotliCompress(
          buffer,
          { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } },
          onDone
        );
      } else {
        zlib.gzip(buffer, { level: 6 }, onDone);
      }
    };

    res.json = (body) => {
      if (res.getHeader('Content-Encoding')) {
        return originalJson(body);
      }
      const jsonText = JSON.stringify(body);
      const buffer = Buffer.from(jsonText, 'utf8');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');

      if (buffer.length < threshold) {
        return originalEnd(buffer);
      }
      sendCompressedBuffer(buffer);
      return res;
    };

    res.write = (chunk, enc, cb) => {
      if (handled) return true;
      return originalWrite(chunk, enc, cb);
    };

    res.end = (chunk, enc, cb) => {
      if (handled || res.headersSent || res.getHeader('Content-Encoding')) {
        return originalEnd(chunk, enc, cb);
      }
      const cType = String(res.getHeader('Content-Type') || '');
      if (chunk && COMPRESSIBLE_CONTENT_TYPE.test(cType)) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), enc || 'utf8');
        if (buffer.length >= threshold) {
          sendCompressedBuffer(buffer);
          return res;
        }
      }
      return originalEnd(chunk, enc, cb);
    };

    return next();
  };
}
