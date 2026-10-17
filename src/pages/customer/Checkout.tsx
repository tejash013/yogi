import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Button, Card } from '@/components/ui';
import { ROUTES } from '@/constants';
import { ordersApi } from '@/api';
import { getApiErrorMessage } from '@/api/errors';
import { useAuthStore, useCartStore, useOrderSyncStore, useTenantStore } from '@/store';
import GoogleAuthButton from '@/components/auth/GoogleAuthButton';

type DiningType = 'dine-in' | 'takeaway';

export default function Checkout() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const { currentRestaurant, currentBranch } = useTenantStore();
  const isOutletPaused = currentRestaurant?.isActive === false || currentBranch?.isActive === false;
  const cartTableNumber = useCartStore((state) => state.tableNumber);
  const cartTableId = useCartStore((state) => state.tableId);
  const { items, subtotal, clearCart } = useCartStore();
  const [diningType, setDiningType] = useState<DiningType>('dine-in');
  const [tableNumber, setTableNumber] = useState(cartTableNumber ? String(cartTableNumber) : '');
  const [tableId, setTableId] = useState(cartTableId || '');
  const cartSpecialInstructions = useCartStore((state) => state.specialInstructions);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [formData, setFormData] = useState(() => {
    const defaultNotes = cartSpecialInstructions || items.map((i) => i.specialInstructions).filter(Boolean).join(', ') || '';
    return {
      name: user ? `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || 'Customer' : '',
      email: user?.email ?? '',
      phone: user?.phone ?? '',
      notes: defaultNotes,
    };
  });
  const [isProcessing, setIsProcessing] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!formData.notes) {
      const defaultNotes = cartSpecialInstructions || items.map((i) => i.specialInstructions).filter(Boolean).join(', ') || '';
      if (defaultNotes) {
        setFormData((prev) => ({ ...prev, notes: defaultNotes }));
      }
    }
  }, [cartSpecialInstructions, items]);

  useEffect(() => {
    if (user) {
      setFormData((prev) => ({
        ...prev,
        name: prev.name || `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || 'Customer',
        email: prev.email || user.email || '',
        phone: prev.phone || user.phone || '',
      }));
    }
  }, [user]);

  useEffect(() => {
    if (cartTableNumber) {
      setTableNumber(String(cartTableNumber));
    }
  }, [cartTableNumber]);

  useEffect(() => {
    if (cartTableId) setTableId(cartTableId);
  }, [cartTableId]);

  const finalTotal = subtotal;

  const executeOrderPlacement = async (activeUser?: any) => {
    const effectiveUser = activeUser || useAuthStore.getState().user;
    const customerId = effectiveUser?.id ?? effectiveUser?._id;

    if (!customerId) {
      setIsAuthModalOpen(true);
      return;
    }

    if (isOutletPaused) {
      setSubmitError('This restaurant outlet is currently paused by management and cannot accept orders.');
      return;
    }

    if (items.length === 0) {
      setSubmitError('Your cart is empty.');
      return;
    }

    setIsProcessing(true);
    setSubmitError(null);

    try {
      const activeTableNum = cartTableNumber && Number.isFinite(cartTableNumber) && cartTableNumber > 0 && cartTableNumber < 1000 ? cartTableNumber : undefined;
      const userName = effectiveUser ? `${effectiveUser.firstName ?? ''} ${effectiveUser.lastName ?? ''}`.trim() : formData.name.trim();
      const userPhone = effectiveUser?.phone || formData.phone.trim();
      const userEmail = effectiveUser?.email || formData.email.trim();

      const notes = [
        formData.notes,
        userName ? `Customer: ${userName}` : '',
        userPhone ? `Phone: ${userPhone}` : '',
        userEmail ? `Email: ${userEmail}` : '',
        diningType === 'dine-in' && (activeTableNum || tableNumber) ? `Table ${activeTableNum || tableNumber}` : '',
        'Payment: cash',
      ].filter(Boolean).join(' | ');

      const response = await ordersApi.create({
        userId: String(customerId),
        tableId: diningType === 'dine-in' ? (tableId || (activeTableNum ? String(activeTableNum) : undefined)) : undefined,
        items: items.map((item) => ({
          menuItem: item.menuItemId,
          name: item.name,
          price: item.price,
          quantity: item.quantity,
          specialInstructions: item.specialInstructions || formData.notes || undefined,
        })),
        orderType: diningType,
        paymentStatus: 'pending',
        notes: notes || undefined,
      });

      const createdOrder = (response?.data?.data ?? response?.data) as any;
      const orderId = createdOrder?._id ?? createdOrder?.id ?? 'unknown';
      const orderNumber = createdOrder?.orderNumber ?? `ORD-${String(orderId).slice(-6).toUpperCase()}`;

      useOrderSyncStore.getState().notifyOrderChange({
        type: 'create',
        orderId,
        status: 'pending',
        at: new Date().toISOString(),
      });

      clearCart();
      setIsAuthModalOpen(false);
      navigate(ROUTES.CUSTOMER.ORDER_SUCCESS, {
        state: {
          orderId,
          orderNumber,
        },
      });
    } catch (error: any) {
      const message = getApiErrorMessage(error, 'We could not place your order. Please try again.');

      if (error?.response?.status === 409) {
        setSubmitError('One or more items in your cart are no longer available in the required quantity. Please adjust the cart and try again.');
        return;
      }

      setSubmitError(message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }

    await executeOrderPlacement(user);
  };

  const handleAuthSuccess = async () => {
    const updatedUser = useAuthStore.getState().user;
    if (updatedUser) {
      setFormData((prev) => ({
        ...prev,
        name: `${updatedUser.firstName ?? ''} ${updatedUser.lastName ?? ''}`.trim() || 'Customer',
        email: updatedUser.email || '',
        phone: updatedUser.phone || '',
      }));
    }
    setIsAuthModalOpen(false);
    await executeOrderPlacement(updatedUser);
  };

  return (
    <div className="space-y-6 pb-8">
      <div>
        <h1 className="text-2xl font-black text-neutral-900 dark:text-white">Order Checkout</h1>
        <p className="text-xs text-neutral-500">Fast 1-click confirmation · Live order tracking & invoice</p>
      </div>

      {isOutletPaused && (
        <div className="mb-6 rounded-3xl border-2 border-rose-500 bg-rose-500/10 p-5 text-rose-900 dark:text-rose-200 shadow-md">
          <div className="flex items-center gap-4">
            <span className="text-3xl">⏸️</span>
            <div>
              <h3 className="font-black text-lg text-rose-900 dark:text-rose-100">Restaurant Outlet Paused</h3>
              <p className="text-xs font-bold mt-1 text-rose-800 dark:text-rose-300">
                {currentRestaurant?.name || 'This outlet'} is currently paused or inactive and is not accepting orders.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Account Verification & Session Status Banner */}
      {user ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 shadow-sm dark:border-emerald-900/50 dark:bg-emerald-950/30">
          <div className="flex items-center gap-3">
            {user.avatar ? (
              <img
                src={user.avatar}
                alt="Profile"
                className="h-10 w-10 rounded-full border-2 border-emerald-300 object-cover dark:border-emerald-700"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-sm font-black text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
                {(user.firstName?.[0] || 'U').toUpperCase()}
              </div>
            )}
            <div>
              <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                Ordering as {user.firstName} {user.lastName || ''}
              </p>
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                {user.email || user.phone || 'Verified Customer'} · Order will be linked to your account
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-emerald-200/90 px-2.5 py-0.5 text-[10px] font-bold text-emerald-900 dark:bg-emerald-900/90 dark:text-emerald-200">
              ✓ Active 3-Month Session
            </span>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-sm dark:border-amber-900/40 dark:bg-amber-950/20">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="text-2xl">⚡</span>
              <div>
                <p className="text-xs font-black text-amber-950 dark:text-amber-200">
                  Fast 1-Tap Google Sign-In at Confirmation
                </p>
                <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                  Sign in once to attach your order, track live kitchen prep, and view digital receipts. Your session stays active for 3 months!
                </p>
              </div>
            </div>
            <div className="sm:w-56 shrink-0">
              <GoogleAuthButton mode="signin" onSuccess={handleAuthSuccess} />
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handlePlaceOrder}>
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {/* Dining Type */}
            <Card>
              <h3 className="mb-3 font-bold text-neutral-900 dark:text-white">1. Select Dining Type</h3>
              <div className="grid grid-cols-2 gap-3">
                {(['dine-in', 'takeaway'] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setDiningType(type)}
                    className={`rounded-2xl border-2 p-3.5 text-center transition-all ${
                      diningType === type
                        ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                        : 'border-neutral-200 hover:border-neutral-300 dark:border-neutral-700'
                    }`}
                  >
                    <span className="text-2xl">
                      {type === 'dine-in' ? '🍽️' : '🛍️'}
                    </span>
                    <p className={`mt-1 text-xs font-bold ${
                      diningType === type ? 'text-primary-600' : 'text-neutral-600 dark:text-neutral-300'
                    }`}>
                      {type === 'dine-in' ? 'Dine In' : 'Takeaway'}
                    </p>
                  </button>
                ))}
              </div>

              {/* Special Cooking Instructions */}
              <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-neutral-800">
                <label className="mb-1.5 block text-xs font-bold text-neutral-700 dark:text-neutral-300">
                  Special Cooking Instructions / Food Notes
                </label>
                <input
                  type="text"
                  placeholder="e.g. Less spicy, no onions, extra sauce..."
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-xs text-neutral-900 placeholder-neutral-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                />
              </div>
            </Card>

            {/* Payment Method */}
            <Card>
              <h3 className="mb-1 font-bold text-neutral-900 dark:text-white">2. Payment Method</h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-3">
                Pay directly at counter or table
              </p>
              <div className="flex items-center gap-3.5 rounded-2xl border-2 border-primary-500 bg-primary-50/80 p-4 dark:bg-primary-950/40">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white shadow-sm dark:bg-neutral-800 text-2xl">
                  💵
                </span>
                <div>
                  <p className="text-sm font-bold text-primary-600 dark:text-primary-400">
                    Pay at Counter / Table
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Cash payment processed upon dining
                  </p>
                </div>
              </div>
            </Card>
          </div>

          {/* Order Summary Sidebar */}
          <div>
            <Card>
              <h3 className="mb-4 text-lg font-semibold text-neutral-900 dark:text-white">Order Summary</h3>

              {/* Items */}
              <div className="mb-4 space-y-2">
                {items.map((item) => (
                  <div key={item.menuItemId} className="flex justify-between text-sm">
                    <span className="text-neutral-600 dark:text-neutral-400">
                      {item.name} x{item.quantity}
                    </span>
                    <span className="font-medium">₹{(item.price * item.quantity).toFixed(2)}</span>
                  </div>
                ))}
              </div>

              <hr className="mb-4 border-neutral-200 dark:border-neutral-600" />

              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-neutral-500">Subtotal</span>
                  <span>₹{subtotal.toFixed(2)}</span>
                </div>

                <hr className="border-neutral-200 dark:border-neutral-600" />
                <div className="flex justify-between">
                  <span className="font-semibold">Total</span>
                  <span className="text-xl font-bold text-primary-500">₹{finalTotal.toFixed(2)}</span>
                </div>
              </div>

              {submitError && (
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600 dark:border-red-900/60 dark:bg-red-900/10 dark:text-red-300">
                  {submitError}
                </div>
              )}

              <Button
                type="submit"
                fullWidth
                size="lg"
                className="mt-6 font-bold"
                disabled={isProcessing || isOutletPaused}
                isLoading={isProcessing}
              >
                {isOutletPaused
                  ? 'Outlet Paused (Orders Disabled)'
                  : isProcessing
                  ? 'Placing Order...'
                  : user
                  ? `Place Order · ₹${finalTotal.toFixed(2)}`
                  : `Confirm & Sign In with Google · ₹${finalTotal.toFixed(2)}`}
              </Button>

              {!user && (
                <p className="mt-3 text-center text-[11px] text-neutral-500 dark:text-neutral-400">
                  🔒 Fast Google Sign-in · Minimum 3 months active session
                </p>
              )}
            </Card>
          </div>
        </div>
      </form>

      {/* 
        FAST GOOGLE SIGN-IN MODAL
        Opens when an unauthenticated customer clicks "Place Order" to finalize order seamlessly.
      */}
      {isAuthModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="relative w-full max-w-md rounded-3xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900">
            {/* Close button */}
            <button
              type="button"
              onClick={() => setIsAuthModalOpen(false)}
              className="absolute right-4 top-4 rounded-full p-2 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-800 dark:hover:text-neutral-200 transition-colors"
            >
              ✕
            </button>

            <div className="text-center">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-50 text-2xl dark:bg-primary-950/60">
                🔐
              </div>
              <h2 className="text-xl font-black text-neutral-900 dark:text-white">
                Sign in to Confirm Order
              </h2>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                1-tap Google login verifies your order and enables live kitchen tracking. No passwords needed!
              </p>
            </div>

            {/* Order summary pill */}
            <div className="my-5 rounded-2xl border border-neutral-100 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-800/60">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-neutral-700 dark:text-neutral-300">
                  {diningType === 'dine-in' && (tableNumber || cartTableNumber) ? `Table #${tableNumber || cartTableNumber}` : 'Takeaway Order'}
                </span>
                <span className="text-neutral-500">{items.length} item(s)</span>
                <span className="font-extrabold text-primary-600 dark:text-primary-400">
                  ₹{finalTotal.toFixed(2)}
                </span>
              </div>
            </div>

            {/* Fast 1-click Google Sign-in */}
            <div className="space-y-4">
              <GoogleAuthButton mode="signin" onSuccess={handleAuthSuccess} />

              <div className="rounded-xl bg-neutral-100/80 p-3 text-left dark:bg-neutral-800/80">
                <p className="text-[11px] font-bold text-neutral-700 dark:text-neutral-300">
                  ✨ Why do we ask for sign-in?
                </p>
                <ul className="mt-1.5 space-y-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                  <li>• Immediate live status updates as chef cooks your food</li>
                  <li>• Instant digital tax invoice saved for your records</li>
                  <li>• <strong>3-Month Active Session:</strong> You won't have to log in again!</li>
                </ul>
              </div>

              <div className="flex items-center justify-center gap-2 pt-2 text-xs text-neutral-500">
                <span>Or prefer email/phone?</span>
                <Link
                  to={`${ROUTES.AUTH.LOGIN}?redirect=${encodeURIComponent(ROUTES.CUSTOMER.CHECKOUT)}`}
                  className="font-bold text-primary-600 hover:underline dark:text-primary-400"
                >
                  Sign in with password
                </Link>
              </div>

              <button
                type="button"
                onClick={() => setIsAuthModalOpen(false)}
                className="w-full text-center text-xs font-semibold text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300"
              >
                Back to Cart
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
