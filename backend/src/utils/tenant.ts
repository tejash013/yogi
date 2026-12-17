import { Types } from 'mongoose';
import Restaurant from '../models/Restaurant.js';
import Branch from '../models/Branch.js';

export const DEFAULT_RESTAURANT_ID = new Types.ObjectId('000000000000000000000001');
export const DEFAULT_BRANCH_ID = new Types.ObjectId('000000000000000000000002');

export function tenantIdsFromRequest(req: any) {
  const role = req.user?.role;
  const userRest = req.user?.restaurantId;
  const userBranch = req.user?.branchId;

  const validId = (value: unknown): string | null =>
    value && Types.ObjectId.isValid(String(value)) ? String(value) : null;

  // Fixed-outlet staff are strictly locked to their assigned restaurant and branch
  if (role && ['manager', 'cashier', 'chef'].includes(role)) {
    return {
      restaurantId: validId(userRest) || String(DEFAULT_RESTAURANT_ID),
      branchId: validId(userBranch) || String(DEFAULT_BRANCH_ID),
    };
  }

  // Restaurant owners are locked to their own restaurant, while able to switch branches within it
  if (role === 'owner') {
    const queryBranch = req.query?.branchId;
    const headerBranch = req.headers?.['x-branch-id'];
    return {
      restaurantId: validId(userRest) || String(DEFAULT_RESTAURANT_ID),
      branchId: validId(queryBranch) || validId(headerBranch) || validId(userBranch) || String(DEFAULT_BRANCH_ID),
    };
  }

  const queryRest = req.query?.restaurantId;
  const headerRest = req.headers?.['x-restaurant-id'];
  const queryBranch = req.query?.branchId;
  const headerBranch = req.headers?.['x-branch-id'];

  const restaurantId =
    validId(queryRest) ||
    validId(headerRest) ||
    validId(userRest) ||
    String(DEFAULT_RESTAURANT_ID);

  const branchId =
    validId(queryBranch) ||
    validId(headerBranch) ||
    validId(userBranch) ||
    String(DEFAULT_BRANCH_ID);

  return { restaurantId, branchId };
}

export function tenantFilter(req: any) {
  return tenantIdsFromRequest(req);
}

export function assertTenantMatch(document: any, tenant: { restaurantId: string; branchId: string }) {
  return String(document?.restaurantId) === tenant.restaurantId && String(document?.branchId) === tenant.branchId;
}

const OUTLET_STATUS_TTL_MS = 30_000;
const outletStatusCache = new Map<string, { active: boolean; expiresAt: number }>();

export function invalidateOutletStatusCache() {
  outletStatusCache.clear();
}

export async function isOutletActive(restaurantId: string, branchId: string): Promise<boolean> {
  const key = `${restaurantId}:${branchId}`;
  const cached = outletStatusCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.active;
  }

  const [restaurant, branch] = await Promise.all([
    Restaurant.findById(restaurantId).select('isActive').lean().exec(),
    Branch.findById(branchId).select('isActive').lean().exec(),
  ]);

  const active = !((restaurant && !restaurant.isActive) || (branch && !branch.isActive));
  outletStatusCache.set(key, { active, expiresAt: Date.now() + OUTLET_STATUS_TTL_MS });
  return active;
}

export function setPublicCatalogCacheHeaders(req: any, res: any, maxAgeSeconds = 60, swrSeconds = 300) {
  if (!req.user) {
    res.setHeader('Cache-Control', `public, max-age=${maxAgeSeconds}, stale-while-revalidate=${swrSeconds}`);
    res.setHeader('Vary', 'x-restaurant-id, x-branch-id, Authorization');
  }
}
