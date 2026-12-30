import { Router } from 'express';
import {
  delEncryptedCache,
  getEncryptedCache,
  setEncryptedCache
} from '../../shared/redisCipher.js';
import { getPool } from './db.js';

const router = Router();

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

router.get('/', async (_req, res) => {
  try {
    const cached = await getEncryptedCache('products:all', 60);
    if (cached) {
      return res.json({ products: cached });
    }

    const pool = getPool();
    const [rows] = await pool.execute(
      'SELECT id, name, description, price, stock, created_by, created_at, updated_at FROM products ORDER BY id DESC'
    );
    await setEncryptedCache('products:all', rows, 60);
    return res.json({ products: rows });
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
    const cached = await getEncryptedCache(cacheKey, 60);
    if (cached) {
      return res.json({ product: cached });
    }

    const pool = getPool();
    const [rows] = await pool.execute(
      'SELECT id, name, description, price, stock, created_by, created_at, updated_at FROM products WHERE id = ? LIMIT 1',
      [productId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }
    await setEncryptedCache(cacheKey, rows[0], 60);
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
      'SELECT id, name, description, price, stock, created_by, created_at, updated_at FROM products WHERE id = ? LIMIT 1',
      [result.insertId]
    );
    await delEncryptedCache('products:all');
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
      'SELECT id, name, description, price, stock, created_by, created_at, updated_at FROM products WHERE id = ? LIMIT 1',
      [productId]
    );
    await delEncryptedCache('products:all', `products:item:${productId}`);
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
    await delEncryptedCache('products:all', `products:item:${productId}`);
    return res.json({ deletedId: productId });
  } catch (err) {
    console.error('[product-service] delete error:', err);
    return res.status(500).json({ error: 'Failed to delete product' });
  }
});

export default router;
