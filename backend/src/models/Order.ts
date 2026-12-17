import { Schema, model } from 'mongoose';
import { DEFAULT_RESTAURANT_ID, DEFAULT_BRANCH_ID } from '../utils/tenant.js';

const orderItemSchema = new Schema(
  {
    menuItem: { type: Schema.Types.ObjectId, ref: 'MenuItem', required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true },
  },
  { _id: false }
);

const orderSchema = new Schema(
  {
    restaurantId: { type: Schema.Types.ObjectId, ref: 'Restaurant', required: true, default: DEFAULT_RESTAURANT_ID, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, default: DEFAULT_BRANCH_ID, index: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    table: { type: Schema.Types.ObjectId, ref: 'Table' },
    items: { type: [orderItemSchema], default: [] },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'preparing', 'ready', 'served', 'completed', 'cancelled'],
      default: 'pending',
    },
    paymentStatus: {
      type: String,
      enum: ['pending', 'paid', 'failed', 'refunded'],
      default: 'pending',
    },
    orderType: { type: String, enum: ['dine-in', 'takeaway', 'delivery'], default: 'dine-in' },
    deliveryAddress: { type: String, trim: true },
    subtotal: { type: Number, required: true, default: 0 },
    taxes: { type: Number, required: true, default: 0 },
    total: { type: Number, required: true, default: 0 },
    notes: { type: String, trim: true },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

orderSchema.virtual('tableNumber').get(function () {
  if (!this.table) return undefined;
  if (typeof this.table === 'object' && (this.table as any).label) {
    const num = parseInt(String((this.table as any).label).replace(/\D/g, ''), 10);
    return Number.isFinite(num) ? num : undefined;
  }
  return undefined;
});

orderSchema.index({ restaurantId: 1, branchId: 1, createdAt: -1 });
orderSchema.index({ restaurantId: 1, branchId: 1, status: 1, createdAt: -1 });
orderSchema.index({ restaurantId: 1, branchId: 1, user: 1, createdAt: -1 });

export default model('Order', orderSchema);
