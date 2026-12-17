import request from 'supertest';
import { strict as assert } from 'assert';
import { app } from '../dist/app.js';
import User from '../dist/models/User.js';
import Employee from '../dist/models/Employee.js';
import Inventory from '../dist/models/Inventory.js';
import Invoice from '../dist/models/Invoice.js';
import Order from '../dist/models/Order.js';
import Restaurant from '../dist/models/Restaurant.js';
import Branch from '../dist/models/Branch.js';
import { signAccessToken } from '../dist/utils/jwt.js';

describe('Paginated endpoints', () => {
  let managerToken;
  let restaurant;
  let branch;

  before(async () => {
    restaurant = await Restaurant.create({
      name: 'Pagination Bistro',
      slug: `pagination-bistro-${Date.now()}`,
      isActive: true,
    });
    branch = await Branch.create({
      restaurantId: restaurant._id,
      name: 'Main',
      slug: `main-pag-${Date.now()}`,
      isActive: true,
    });

    const manager = await User.create({
      restaurantId: restaurant._id,
      branchId: branch._id,
      firstName: 'Page',
      lastName: 'Manager',
      email: `page-mgr-${Date.now()}@example.com`,
      phone: '9876543200',
      password: 'hash',
      role: 'manager',
      status: 'active',
    });
    managerToken = signAccessToken({
      id: manager._id,
      role: manager.role,
      email: manager.email,
      tokenVersion: manager.tokenVersion,
      restaurantId: restaurant._id,
      branchId: branch._id,
    });

    for (let i = 1; i <= 3; i++) {
      await Employee.create({
        restaurantId: restaurant._id,
        branchId: branch._id,
        name: `Emp ${i}`,
        email: `emp${i}-${Date.now()}@example.com`,
        phone: `900000000${i}`,
        role: 'cashier',
        shift: 'morning',
        salary: 15000,
      });

      await Inventory.create({
        restaurantId: restaurant._id,
        branchId: branch._id,
        name: `Item ${i}`,
        category: 'Produce',
        quantity: 10,
        unit: 'kg',
        minStockLevel: 2,
        unitPrice: 50,
      });

      const order = await Order.create({
        restaurantId: restaurant._id,
        branchId: branch._id,
        user: manager._id,
        items: [],
        subtotal: 100 * i,
        taxes: 0,
        total: 100 * i,
      });

      await Invoice.create({
        restaurantId: restaurant._id,
        branchId: branch._id,
        order: order._id,
        amount: 100 * i,
        paymentMethod: 'cash',
        status: 'paid',
        idempotencyKey: `pag-inv-${i}-${Date.now()}`,
      });
    }
  });

  it('returns page 2 items and accurate total for employees', async () => {
    const res = await request(app)
      .get('/api/employees?page=2&limit=2')
      .set('Authorization', `Bearer ${managerToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 1);
    assert.equal(res.body.pagination.total, 3);
    assert.equal(res.body.pagination.totalPages, 2);
  });

  it('returns page 2 items and accurate total for inventory', async () => {
    const res = await request(app)
      .get('/api/inventory?page=2&limit=2')
      .set('Authorization', `Bearer ${managerToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 1);
    assert.equal(res.body.pagination.total, 3);
    assert.equal(res.body.pagination.totalPages, 2);
  });

  it('returns page 2 items and accurate total for invoices', async () => {
    const res = await request(app)
      .get('/api/invoices?page=2&limit=2')
      .set('Authorization', `Bearer ${managerToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 1);
    assert.equal(res.body.pagination.total, 3);
    assert.equal(res.body.pagination.totalPages, 2);
  });
});
