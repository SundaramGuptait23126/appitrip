/** Parse bounded page and limit parameters from query input. */
export function parsePagination(query = {}, { defaultLimit = 12, maxLimit = 50 } = {}) {
  const rawPage = Number.parseInt(query?.page, 10);
  const rawLimit = Number.parseInt(query?.limit, 10);

  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const limit =
    Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(maxLimit, rawLimit) : defaultLimit;
  const offset = (page - 1) * limit;

  return { page, limit, offset };
}

/** Build standardized pagination metadata for paginated list responses. */
export function buildPaginationMeta(page, limit, total) {
  const safeTotal = Math.max(0, Number(total) || 0);
  const totalPages = Math.max(1, Math.ceil(safeTotal / limit));
  return {
    page,
    limit,
    total: safeTotal,
    totalPages,
    hasNext: page < totalPages,
    hasPrev: page > 1
  };
}
