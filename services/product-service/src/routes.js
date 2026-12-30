import { Router } from 'express';
import { buildPaginationMeta, parsePagination } from '../../shared/pagination.js';
import {
  bumpCacheVersion,
  delEncryptedCache,
  getEncryptedCache,
  getVersionedEncryptedCache,
  setEncryptedCache,
  setVersionedEncryptedCache
} from '../../shared/redisCipher.js';
import { getPool } from './db.js';

const router = Router();

const LIST_CACHE_TTL_SECONDS = 300;
const DETAIL_CACHE_TTL_SECONDS = 300;

const LIST_COLUMNS = 'id, name, LEFT(IFNULL(description, ""), 120) AS description, price, stock';
const DETAIL_COLUMNS = 'id, name, description, price, stock, created_by, created_at, updated_at';

function formatProductListRow(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description || '',
    price: Number(row.price),
    stock: Number(row.stock)
  };
}

/** Query paginated lean products using indexed ORDER BY id DESC, parallel Promise.all, and catalog Redis. */
export async function fetchPaginatedProducts({ page = 1, limit = 12, search = '', price = 'all' } = {}) {
  const conditions = [];
  const params = [];

  const bucket = String(price || 'all').trim().toLowerCase();
  if (bucket === 'budget') {
    conditions.push('price <= 2500');
  } else if (bucket === 'mid') {
    conditions.push('price > 2500 AND price <= 6000');
  } else if (bucket === 'luxury') {
    conditions.push('price > 6000');
  }

  const term = String(search || '').trim();
  const normalizedTerm = term.toLowerCase() === 'all' ? '' : term;
  if (normalizedTerm) {
    conditions.push('(name LIKE ? OR description LIKE ?)');
    const like = `%${normalizedTerm.slice(0, 80)}%`;
    params.push(like, like);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const searchKey = normalizedTerm ? normalizedTerm.toLowerCase() : 'all';
  const offset = (page - 1) * limit;

  const logicalKey = `p${page}:l${limit}:s${searchKey}:pr${bucket}`;
  const cached = await getVersionedEncryptedCache('products', logicalKey, LIST_CACHE_TTL_SECONDS);
  if (cached.hit && cached.data && Array.isArray(cached.data.products)) {
    return cached.data;
  }

  const pool = getPool();
  const [dataResult, countResult] = await Promise.all([
    pool.query(
      `SELECT ${LIST_COLUMNS} FROM products ${whereClause} ORDER BY id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    ),
    pool.query(`SELECT COUNT(*) AS total FROM products ${whereClause}`, params)
  ]);

  const [rows] = dataResult;
  const total = Number(countResult[0]?.[0]?.total || 0);
  const payload = {
    products: rows.map(formatProductListRow),
    pagination: buildPaginationMeta(page, limit, total)
  };
  setVersionedEncryptedCache('products', logicalKey, payload, LIST_CACHE_TTL_SECONDS, cached.version).catch(
    () => {}
  );
  return payload;
}

/** Pre-warm default product catalog page into dedicated Redis/Valkey at startup. */
export async function warmProductListCache() {
  try {
    await fetchPaginatedProducts({ page: 1, limit: 12, search: '', price: 'all' });
  } catch (err) {
    console.warn('[product-service] initial cache warm skipped:', err.message);
  }
}

function getUserContext(req) {
  const userId = Number(req.get('x-user-id'));
  const role = req.get('x-user-role') || 'user';
  return { userId, role };
}

function parseProductPayload(body) {
  const { name, description = '', price, stock = 0 } = body || {};
  if (!name || String(name).trim().length < 2 || String(name).trim().length > 150) {
    return { error: 'Product name must be between 2 and 150 characters' };
  }
  const numPrice = Number(price);
  if (!Number.isFinite(numPrice) || numPrice < 0) {
    return { error: 'Price must be a valid non-negative number' };
  }
  const numStock = Number(stock);
  if (!Number.isInteger(numStock) || numStock < 0) {
    return { error: 'Stock must be a non-negative integer' };
  }
  return {
    value: {
      name: String(name).trim(),
      description: String(description || '').trim(),
      price: Number(numPrice.toFixed(2)),
      stock: numStock
    }
  };
}

router.get('/', async (req, res) => {
  try {
    const { page, limit } = parsePagination(req.query, { defaultLimit: 12, maxLimit: 50 });
    const payload = await fetchPaginatedProducts({
      page,
      limit,
      search: req.query?.search,
      price: req.query?.price
    });
    return res.json(payload);
  } catch (err) {
    console.error('[product-service] list error:', err);
    return res.status(500).json({ error: 'Failed to load products' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Invalid product ID' });
    }
    const cacheKey = `products:item:${productId}`;
    const cached = await getEncryptedCache(cacheKey, DETAIL_CACHE_TTL_SECONDS);
    if (cached) {
      return res.json({ product: cached });
    }

    const pool = getPool();
    const [rows] = await pool.execute(
      `SELECT ${DETAIL_COLUMNS} FROM products WHERE id = ? LIMIT 1`,
      [productId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }
    await setEncryptedCache(cacheKey, rows[0], DETAIL_CACHE_TTL_SECONDS);
    return res.json({ product: rows[0] });
  } catch (err) {
    console.error('[product-service] get error:', err);
    return res.status(500).json({ error: 'Failed to load product' });
  }
});

router.post('/', async (req, res) => {
  try {
    const { userId, role } = getUserContext(req);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    if (role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }

    const parsed = parseProductPayload(req.body);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }

    const { name, description, price, stock } = parsed.value;
    const pool = getPool();
    const [result] = await pool.execute(
      'INSERT INTO products (name, description, price, stock, created_by) VALUES (?, ?, ?, ?, ?)',
      [name, description, price, stock, userId]
    );

    const [rows] = await pool.execute(
      `SELECT ${DETAIL_COLUMNS} FROM products WHERE id = ? LIMIT 1`,
      [result.insertId]
    );
    await bumpCacheVersion('products');
    return res.status(201).json({ product: rows[0] });
  } catch (err) {
    console.error('[product-service] create error:', err);
    return res.status(500).json({ error: 'Failed to create product' });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { userId, role } = getUserContext(req);
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Invalid product ID' });
    }

    const pool = getPool();
    const [existing] = await pool.execute('SELECT created_by FROM products WHERE id = ? LIMIT 1', [productId]);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }
    if (existing[0].created_by !== userId && role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const parsed = parseProductPayload(req.body);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }

    const { name, description, price, stock } = parsed.value;
    await pool.execute(
      'UPDATE products SET name = ?, description = ?, price = ?, stock = ? WHERE id = ?',
      [name, description, price, stock, productId]
    );

    const [rows] = await pool.execute(
      `SELECT ${DETAIL_COLUMNS} FROM products WHERE id = ? LIMIT 1`,
      [productId]
    );
    await Promise.all([
      bumpCacheVersion('products'),
      delEncryptedCache(`products:item:${productId}`)
    ]);
    return res.json({ product: rows[0] });
  } catch (err) {
    console.error('[product-service] update error:', err);
    return res.status(500).json({ error: 'Failed to update product' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const { userId, role } = getUserContext(req);
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Invalid product ID' });
    }

    const pool = getPool();
    const [existing] = await pool.execute('SELECT created_by FROM products WHERE id = ? LIMIT 1', [productId]);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }
    if (existing[0].created_by !== userId && role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    await pool.execute('DELETE FROM products WHERE id = ?', [productId]);
    await Promise.all([
      bumpCacheVersion('products'),
      delEncryptedCache(`products:item:${productId}`)
    ]);
    return res.json({ deletedId: productId });
  } catch (err) {
    console.error('[product-service] delete error:', err);
    return res.status(500).json({ error: 'Failed to delete product' });
  }
});

export default router;
