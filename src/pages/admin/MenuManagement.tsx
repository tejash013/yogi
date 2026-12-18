import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button, Card, CardHeader, CardContent, Table, Badge, Search } from '@/components/ui';
import { PageHeader } from '@/components/common';
import { categoriesApi, menuApi } from '@/api';
import { getApiErrorMessage } from '@/api/errors';
import { APP_CONFIG } from '@/constants';
import { useOrderSyncStore, useTenantStore } from '@/store';
import type { Column } from '@/components/ui';

type MenuItemRow = {
  id?: string;
  title: string;
  description: string;
  category: string;
  categoryId: string;
  categoryActive: boolean;
  price: number;
  image: string;
  tags: string[];
  isPopular: boolean;
  isRecommended: boolean;
  isActive: boolean;
  status: string;
  rating: number;
};

export default function MenuManagement() {
  const [search, setSearch] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'available' | 'hidden'>('all');
  const [items, setItems] = useState<MenuItemRow[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string; isActive: boolean }[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>();
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const syncVersion = useOrderSyncStore((state) => state.version);
  const branchId = useTenantStore((state) => state.branchId);
  const restaurantId = useTenantStore((state) => state.restaurantId);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    title: '',
    description: '',
    category: '',
    price: '0',
    image: '',
    tags: '',
    isPopular: false,
    isRecommended: false,
    isActive: true,
  });

  const loadData = async () => {
    try {
      setError('');
      const [menuItemsList, categoryResponse] = await Promise.all([
        menuApi.getAllItems({ includeInactive: 'true' }).catch((err) => {
          console.warn('Unable to load menu items:', err);
          return [];
        }),
        categoriesApi.getAllItems({ includeInactive: 'true' }).catch((err) => {
          console.warn('Unable to load categories:', err);
          return [];
        }),
      ]);

      const categoryList = (categoryResponse ?? []).map((category: any) => ({
        id: String(category._id ?? category.id ?? ''),
        name: String(category.name ?? 'General'),
        isActive: category.isActive !== false,
      }));
      const catActiveMap = new Map(categoryList.map((c) => [c.id, c.isActive]));

      const nextItems = (menuItemsList ?? []).map((item: any) => {
        const catId = String(item.category?._id ?? item.categoryId ?? item.category ?? '');
        const itemActive = item.isActive !== false;
        const catActive =
          typeof item.category?.isActive === 'boolean'
            ? item.category.isActive
            : catActiveMap.get(catId) ?? true;
        return {
          id: item._id ?? item.id,
          title: item.title ?? item.name,
          description: item.description ?? '',
          category: item.categoryName ?? item.category?.name ?? 'General',
          categoryId: catId,
          categoryActive: catActive,
          price: Number(item.price ?? 0),
          image: item.image ?? '',
          tags: Array.isArray(item.tags) ? item.tags : [],
          isPopular: Boolean(item.isPopular),
          isRecommended: Boolean(item.isRecommended),
          isActive: itemActive,
          status: itemActive ? 'Available' : 'Hidden',
          rating: Number(item.rating ?? 4.5),
        };
      });

      setItems(nextItems);
      setCategories(categoryList);
    } catch (err: any) {
      setError(err?.message || 'Unable to load menu items. Please try again later.');
    }
  };

  useEffect(() => {
    void loadData();
  }, [syncVersion, branchId, restaurantId]);

  const filteredItems = useMemo(
    () =>
      items.filter((item) => {
        const matchesSearch =
          item.title.toLowerCase().includes(search.toLowerCase()) ||
          item.category.toLowerCase().includes(search.toLowerCase());
        if (!matchesSearch) return false;
        if (visibilityFilter === 'available') return item.isActive && item.categoryActive;
        if (visibilityFilter === 'hidden') return !item.isActive || !item.categoryActive;
        return true;
      }),
    [items, search, visibilityFilter]
  );

  const availableCount = items.filter((item) => item.isActive && item.categoryActive).length;
  const outOfStockCount = items.filter((item) => !item.isActive || !item.categoryActive).length;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSaving(true);
    setError('');

    try {
      if (!form.title || !form.category) {
        throw new Error('Menu name and category are required.');
      }
      const payload = {
        title: form.title,
        description: form.description || 'New menu item',
        category: form.category,
        price: Number(form.price || 0),
        image: form.image ? form.image.trim() : undefined,
        tags: form.tags ? form.tags.split(',').map((tag) => tag.trim()).filter(Boolean) : [],
        isPopular: form.isPopular,
        isRecommended: form.isRecommended,
        isActive: form.isActive,
      };

      if (editingId) {
        await menuApi.update(editingId, payload);
      } else {
        await menuApi.create(payload);
      }

      useOrderSyncStore.getState().notifyResourceChange({
        type: 'create',
        resource: 'menu',
        at: new Date().toISOString(),
      });

      setForm({ title: '', description: '', category: '', price: '0', image: '', tags: '', isPopular: false, isRecommended: false, isActive: true });
      setEditingId(undefined);
      setShowForm(false);
      await loadData();
    } catch (submitError: any) {
      setError(getApiErrorMessage(submitError, 'Unable to save menu item. Please check your inputs and try again.'));
    } finally {
      setIsSaving(false);
    }
  };

  const resetForm = () => {
    setForm({ title: '', description: '', category: '', price: '0', image: '', tags: '', isPopular: false, isRecommended: false, isActive: true });
    setEditingId(undefined);
    setShowForm(false);
  };

  const editItem = (item: MenuItemRow) => {
    setForm({
      title: item.title,
      description: item.description,
      category: item.categoryId,
      price: String(item.price),
      image: item.image,
      tags: item.tags.join(', '),
      isPopular: item.isPopular,
      isRecommended: item.isRecommended,
      isActive: item.isActive,
    });
    setEditingId(item.id);
    setShowForm(true);
  };

  const toggleItemVisibility = async (item: MenuItemRow) => {
    if (!item.id) return;
    setTogglingId(item.id);
    setError('');
    try {
      const nextActive = !item.isActive;
      await menuApi.update(item.id, { isActive: nextActive });
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? { ...row, isActive: nextActive, status: nextActive ? 'Available' : 'Hidden' }
            : row
        )
      );
      useOrderSyncStore.getState().notifyResourceChange({
        type: 'update',
        resource: 'menu',
        at: new Date().toISOString(),
      });
    } catch (toggleError: any) {
      setError(getApiErrorMessage(toggleError, 'Unable to update item availability.'));
    } finally {
      setTogglingId(null);
    }
  };

  const handleImageFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file.');
      return;
    }
    if (file.size > APP_CONFIG.MAX_UPLOAD_SIZE) {
      setError('Please choose an image smaller than 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setForm((current) => ({ ...current, image: String(reader.result) }));
    reader.readAsDataURL(file);
  };

  const handleDeleteItem = async (item: MenuItemRow) => {
    if (!item.id) return;
    const shouldDelete = window.confirm(`Delete "${item.title}" from the menu?`);
    if (!shouldDelete) return;

    try {
      setError('');
      await menuApi.delete(item.id);
      useOrderSyncStore.getState().notifyResourceChange({
        type: 'delete',
        resource: 'menu',
        at: new Date().toISOString(),
      });
      await loadData();
    } catch (deleteError: any) {
      setError(getApiErrorMessage(deleteError, 'Unable to delete menu item. Please try again.'));
    }
  };

  const columns: Column<MenuItemRow>[] = [
    {
      key: 'title',
      header: 'Name',
      render: (item) => (
        <div className="flex items-center gap-3">
          {item.image ? <img src={item.image} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <div className="h-10 w-10 rounded-lg bg-neutral-100 dark:bg-neutral-800" />}
          <span>{item.title}</span>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (item) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <span>{item.category}</span>
          {!item.categoryActive && (
            <Badge variant="warning" size="sm">Category Hidden</Badge>
          )}
        </div>
      ),
    },
    { key: 'price', header: 'Price', render: (item) => `₹${item.price.toFixed(2)}` },
    {
      key: 'status',
      header: 'Menu Visibility',
      render: (item) => (
        <button
          type="button"
          disabled={togglingId === item.id}
          onClick={() => void toggleItemVisibility(item)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition ${
            item.isActive
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
          } disabled:opacity-50`}
          title={item.isActive ? 'Click to hide from menu' : 'Click to show in menu'}
        >
          <span>{item.isActive ? '●' : '○'}</span>
          <span>
            {togglingId === item.id
              ? 'Updating...'
              : item.isActive
              ? item.categoryActive
                ? 'Available (Shown)'
                : 'Item On (Cat. Hidden)'
              : 'Hidden (Unavailable)'}
          </span>
        </button>
      ),
    },
    { key: 'rating', header: 'Rating' },
    {
      key: 'id',
      header: 'Actions',
      render: (item) => (
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => editItem(item)}>Edit</Button>
          <Button size="sm" variant="danger" onClick={() => handleDeleteItem(item)}>Delete</Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Menu Management"
        description="Manage your restaurant menu items and availability"
        actions={
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Search placeholder="Search menu..." value={search} onChange={(e) => setSearch(e.target.value)} onClear={() => setSearch('')} />
            <Button onClick={() => (showForm ? resetForm() : setShowForm(true))}>{showForm ? 'Close' : 'Add New Item'}</Button>
          </div>
        }
      />

      {showForm ? (
        <Card className="rounded-[1.5rem] border-neutral-200 dark:border-neutral-700">
          <CardContent className="p-6">
            <h2 className="mb-4 text-lg font-semibold text-neutral-900 dark:text-white">{editingId ? 'Edit menu item' : 'Add menu item'}</h2>
            <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-2">
              <div className="md:col-span-2">
                <label className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-200">Menu item name</label>
                <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900" required />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-200">Description</label>
                <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900" rows={3} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-200">Category</label>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900" required>
                  <option value="">Select category</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}{category.isActive ? '' : ' (Hidden)'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-200">Price</label>
                <input type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900" required />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-200">Image URL</label>
                <input value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })} className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900" placeholder="https://..." />
                <label className="mt-2 block text-sm font-medium text-neutral-700 dark:text-neutral-200">Or choose from disk</label>
                <input type="file" accept="image/*" onChange={(e) => handleImageFile(e.target.files?.[0])} className="w-full text-sm text-neutral-600 file:mr-3 file:rounded-lg file:border-0 file:bg-primary-50 file:px-3 file:py-2 file:font-semibold file:text-primary-700 dark:text-neutral-300 dark:file:bg-primary-950 dark:file:text-primary-300" />
                {form.image ? <img src={form.image} alt="Selected menu item" className="mt-2 h-24 w-24 rounded-xl object-cover" /> : null}
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-200">Tags</label>
                <input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900" placeholder="vegetarian, healthy, popular" />
              </div>
              <div className="flex flex-wrap items-center gap-4 md:col-span-2">
                <label className="flex items-center gap-2 text-sm font-medium text-neutral-700 dark:text-neutral-200">
                  <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
                  Available (Show in Menu)
                </label>
                <label className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-200"><input type="checkbox" checked={form.isPopular} onChange={(e) => setForm({ ...form, isPopular: e.target.checked })} /> Popular</label>
                <label className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-200"><input type="checkbox" checked={form.isRecommended} onChange={(e) => setForm({ ...form, isRecommended: e.target.checked })} /> Recommended</label>
              </div>
              <div className="md:col-span-2 flex justify-end gap-3">
                <Button type="button" variant="ghost" onClick={resetForm}>Cancel</Button>
                <Button type="submit" disabled={isSaving}>{isSaving ? 'Saving...' : editingId ? 'Update item' : 'Save item'}</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {error ? (
        <Card className="rounded-[1.5rem] border-red-200 bg-red-50 text-red-800">
          <CardContent>{error}</CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="rounded-[1.5rem] border-neutral-200 p-6 shadow-soft dark:border-neutral-700">
          <p className="text-sm text-neutral-500 dark:text-neutral-400">Total items</p>
          <p className="mt-4 text-3xl font-semibold text-neutral-900 dark:text-white">{filteredItems.length}</p>
          <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">Search results are updated live.</p>
        </Card>
        <Card className="rounded-[1.5rem] border-neutral-200 p-6 shadow-soft dark:border-neutral-700">
          <p className="text-sm text-neutral-500 dark:text-neutral-400">Available</p>
          <p className="mt-4 text-3xl font-semibold text-neutral-900 dark:text-white">{availableCount}</p>
          <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">Includes dishes ready to serve.</p>
        </Card>
        <Card className="rounded-[1.5rem] border-neutral-200 p-6 shadow-soft dark:border-neutral-700">
          <p className="text-sm text-neutral-500 dark:text-neutral-400">Hidden / Unavailable</p>
          <p className="mt-4 text-3xl font-semibold text-neutral-900 dark:text-white">{outOfStockCount}</p>
          <p className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">Hidden from customer & POS menu without deleting.</p>
        </Card>
      </div>

      <Card padding="none">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-xl font-semibold text-neutral-900 dark:text-white">Menu items</h3>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">Click the Menu Visibility badge on any row to hide or show an item instantly.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'available', 'hidden'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setVisibilityFilter(tab)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    visibilityFilter === tab
                      ? 'bg-primary-500 text-white shadow-sm'
                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300'
                  }`}
                >
                  {tab === 'all' ? `All (${items.length})` : tab === 'available' ? `Shown (${availableCount})` : `Hidden (${outOfStockCount})`}
                </button>
              ))}
              <Button variant="outline" onClick={() => void loadData()}>Sync Menu</Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Table columns={columns} data={filteredItems} />
        </CardContent>
      </Card>
    </div>
  );
}

