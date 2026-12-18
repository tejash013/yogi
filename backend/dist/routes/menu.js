import { Router } from 'express';
import Category from '../models/Category.js';
import MenuItem from '../models/MenuItem.js';
import { paginated, success, failure } from '../utils/response.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import { idParamSchema, menuCreateSchema, menuQuerySchema, menuUpdateSchema } from '../validation/schemas.js';
import { authenticate, optionalAuth, requirePermission } from '../middleware/auth.js';
import { permissions } from '../auth/permissions.js';
import { isOutletActive, setPublicCatalogCacheHeaders, tenantFilter } from '../utils/tenant.js';
import { uploadImage } from '../utils/cloudinaryUpload.js';
const router = Router();
function exactTitleRegex(title) {
    return new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
}
async function resolveMenuImage(image, tenant) {
    if (typeof image !== 'string')
        return { value: image };
    const trimmed = image.trim();
    if (!trimmed) {
        return { value: '', metadata: undefined };
    }
    // Already a Cloudinary URL
    if (/cloudinary\.com/i.test(trimmed)) {
        return {
            value: trimmed,
            metadata: { provider: 'cloudinary' },
        };
    }
    const isDataUrl = trimmed.startsWith('data:image/');
    const isRemoteUrl = /^https?:\/\//i.test(trimmed);
    if (!isDataUrl && !isRemoteUrl) {
        return { value: trimmed, metadata: { provider: 'local' } };
    }
    const hasCloudinaryConfig = Boolean(process.env.CLOUDINARY_URL || (process.env.CLOUDINARY_CLOUD_NAME &&
        process.env.CLOUDINARY_API_KEY &&
        process.env.CLOUDINARY_API_SECRET));
    if (hasCloudinaryConfig) {
        try {
            const result = await uploadImage(trimmed, undefined, `restaurants/${tenant.restaurantId}/branches/${tenant.branchId}/menu-items`);
            if (result && result.secure_url) {
                return {
                    value: result.secure_url,
                    metadata: {
                        provider: 'cloudinary',
                        publicId: result.public_id,
                        resourceType: result.resource_type,
                        format: result.format,
                        bytes: result.bytes,
                        width: result.width,
                        height: result.height,
                    },
                };
            }
        }
        catch (cloudErr) {
            console.warn('Cloudinary upload failed, falling back to direct image format:', cloudErr);
        }
    }
    return {
        value: trimmed,
        metadata: { provider: isDataUrl ? 'local' : 'external' },
    };
}
async function getInactiveCategoryIds(tenant) {
    const rows = await Category.find({
        restaurantId: tenant.restaurantId,
        branchId: tenant.branchId,
        isActive: false,
    })
        .select('_id')
        .lean()
        .exec();
    return rows.map((row) => row._id);
}
router.get('/', optionalAuth, validateQuery(menuQuerySchema), async (req, res) => {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 10);
    const q = String(req.query.q ?? '').trim();
    const categoryId = String(req.query.category ?? '').trim();
    const canIncludeInactive = Boolean(req.query.includeInactive === 'true' &&
        req.user &&
        ['manager', 'owner', 'platformAdmin', 'cashier', 'chef'].includes(req.user.role));
    const tenant = tenantFilter(req);
    // If the restaurant or branch is restricted/paused, return 0 items for this outlet
    if (!(await isOutletActive(tenant.restaurantId, tenant.branchId))) {
        return res.json(paginated([], 0, page, limit));
    }
    const filter = {
        restaurantId: tenant.restaurantId,
        branchId: tenant.branchId,
        ...(canIncludeInactive ? {} : { isActive: { $ne: false } }),
    };
    if (!canIncludeInactive) {
        const inactiveCatIds = await getInactiveCategoryIds(tenant);
        if (categoryId) {
            if (inactiveCatIds.some((id) => String(id) === categoryId)) {
                setPublicCatalogCacheHeaders(req, res);
                return res.json(paginated([], 0, page, limit));
            }
            filter.category = categoryId;
        }
        else if (inactiveCatIds.length > 0) {
            filter.category = { $nin: inactiveCatIds };
        }
    }
    else if (categoryId) {
        filter.category = categoryId;
    }
    if (q) {
        filter.$or = [
            { title: { $regex: q, $options: 'i' } },
            { description: { $regex: q, $options: 'i' } },
        ];
    }
    const [total, items] = await Promise.all([
        MenuItem.countDocuments(filter).exec(),
        MenuItem.find(filter)
            .populate('category', 'name isActive')
            .skip((page - 1) * limit)
            .limit(limit)
            .lean()
            .exec(),
    ]);
    setPublicCatalogCacheHeaders(req, res);
    return res.json(paginated(items, total, page, limit));
});
router.get('/popular', optionalAuth, async (req, res) => {
    const tenant = tenantFilter(req);
    if (!(await isOutletActive(tenant.restaurantId, tenant.branchId))) {
        return res.json(success([], 'Popular menu items loaded'));
    }
    const inactiveCatIds = await getInactiveCategoryIds(tenant);
    const items = await MenuItem.find({
        ...tenant,
        isPopular: true,
        isActive: true,
        ...(inactiveCatIds.length > 0 ? { category: { $nin: inactiveCatIds } } : {}),
    })
        .populate('category', 'name isActive')
        .lean()
        .exec();
    setPublicCatalogCacheHeaders(req, res);
    return res.json(success(items, 'Popular menu items loaded'));
});
router.get('/recommended', optionalAuth, async (req, res) => {
    const tenant = tenantFilter(req);
    if (!(await isOutletActive(tenant.restaurantId, tenant.branchId))) {
        return res.json(success([], 'Recommended items loaded'));
    }
    const inactiveCatIds = await getInactiveCategoryIds(tenant);
    const items = await MenuItem.find({
        ...tenant,
        isRecommended: true,
        isActive: true,
        ...(inactiveCatIds.length > 0 ? { category: { $nin: inactiveCatIds } } : {}),
    })
        .populate('category', 'name isActive')
        .lean()
        .exec();
    setPublicCatalogCacheHeaders(req, res);
    return res.json(success(items, 'Recommended items loaded'));
});
router.get('/search', optionalAuth, validateQuery(menuQuerySchema.pick({ q: true })), async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    const tenant = tenantFilter(req);
    if (!(await isOutletActive(tenant.restaurantId, tenant.branchId))) {
        return res.json(paginated([], 0, 1, 10));
    }
    const inactiveCatIds = await getInactiveCategoryIds(tenant);
    const items = await MenuItem.find({
        ...tenant,
        isActive: true,
        ...(inactiveCatIds.length > 0 ? { category: { $nin: inactiveCatIds } } : {}),
        $or: [
            { title: { $regex: q, $options: 'i' } },
            { description: { $regex: q, $options: 'i' } },
        ],
    })
        .populate('category', 'name isActive')
        .lean()
        .exec();
    setPublicCatalogCacheHeaders(req, res);
    return res.json(paginated(items, items.length, 1, items.length));
});
router.get('/:id', optionalAuth, validateParams(idParamSchema), async (req, res) => {
    let item = await MenuItem.findOne({ _id: req.params.id, ...tenantFilter(req) }).populate('category', 'name').lean().exec();
    if (!item) {
        item = await MenuItem.findById(req.params.id).populate('category', 'name').lean().exec();
    }
    if (!item) {
        return res.status(404).json(failure('Menu item not found'));
    }
    setPublicCatalogCacheHeaders(req, res);
    return res.json(success(item, 'Menu item loaded'));
});
router.post('/', authenticate, requirePermission(permissions.menuCreate), validateBody(menuCreateSchema), async (req, res) => {
    try {
        const { title, description, category, price, image, isPopular, isRecommended, tags } = req.body;
        const tenant = tenantFilter(req);
        const duplicate = await MenuItem.findOne({
            ...tenant,
            title: exactTitleRegex(title),
            isActive: true,
        }).select('_id').lean().exec();
        if (duplicate) {
            return res.status(409).json(failure('A menu item with this title already exists in the selected branch'));
        }
        const resolvedImage = await resolveMenuImage(image, tenant);
        const categoryExists = await Category.findOne({ _id: category, ...tenant }).exec();
        if (!categoryExists) {
            return res.status(404).json(failure('Category not found'));
        }
        const menuItem = new MenuItem({
            ...tenant,
            title,
            description,
            category,
            price,
            image: resolvedImage.value,
            imageMetadata: resolvedImage.metadata,
            isPopular: Boolean(isPopular),
            isRecommended: Boolean(isRecommended),
            tags: Array.isArray(tags) ? tags : [],
        });
        await menuItem.save();
        return res.status(201).json(success(menuItem, 'Menu item created successfully'));
    }
    catch (error) {
        console.error('Error creating menu item:', error);
        return res.status(500).json(failure(error?.message || 'Failed to create menu item'));
    }
});
router.patch('/:id', authenticate, requirePermission(permissions.menuUpdate), validateParams(idParamSchema), validateBody(menuUpdateSchema), async (req, res) => {
    try {
        const tenant = tenantFilter(req);
        if (typeof req.body.title === 'string') {
            const duplicate = await MenuItem.findOne({
                ...tenant,
                title: exactTitleRegex(req.body.title),
                isActive: true,
                _id: { $ne: req.params.id },
            }).select('_id').lean().exec();
            if (duplicate) {
                return res.status(409).json(failure('A menu item with this title already exists in the selected branch'));
            }
        }
        if (req.body.category && !(await Category.exists({ _id: req.body.category, ...tenant }))) {
            return res.status(400).json(failure('Category belongs to another branch'));
        }
        const update = { ...req.body };
        if (Object.prototype.hasOwnProperty.call(update, 'image')) {
            const resolvedImage = await resolveMenuImage(update.image, tenant);
            update.image = resolvedImage.value;
            update.imageMetadata = resolvedImage.metadata;
        }
        // Try finding and updating with active branch first
        let item = await MenuItem.findOneAndUpdate({ _id: req.params.id, ...tenant }, update, { new: true }).populate('category', 'name').exec();
        // Fallback: If not found under active branch and user is owner or platformAdmin, search by restaurant
        if (!item && (req.user?.role === 'owner' || req.user?.role === 'platformAdmin')) {
            item = await MenuItem.findOneAndUpdate({ _id: req.params.id, restaurantId: tenant.restaurantId }, update, { new: true }).populate('category', 'name').exec();
        }
        if (!item) {
            return res.status(404).json(failure('Menu item not found'));
        }
        return res.json(success(item, 'Menu item updated successfully'));
    }
    catch (error) {
        console.error('Error updating menu item:', error);
        return res.status(500).json(failure(error?.message || 'Failed to update menu item'));
    }
});
router.delete('/:id', authenticate, requirePermission(permissions.menuDelete), validateParams(idParamSchema), async (req, res) => {
    try {
        const tenant = tenantFilter(req);
        let item = await MenuItem.findOneAndUpdate({ _id: req.params.id, ...tenant }, { isActive: false }, { new: true }).exec();
        if (!item && (req.user?.role === 'owner' || req.user?.role === 'platformAdmin')) {
            item = await MenuItem.findOneAndUpdate({ _id: req.params.id, restaurantId: tenant.restaurantId }, { isActive: false }, { new: true }).exec();
        }
        if (!item) {
            return res.status(404).json(failure('Menu item not found'));
        }
        return res.json(success(item, 'Menu item deactivated successfully'));
    }
    catch (error) {
        console.error('Error deactivating menu item:', error);
        return res.status(500).json(failure(error?.message || 'Failed to deactivate menu item'));
    }
});
export default router;
