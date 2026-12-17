import type { NavigateFunction } from 'react-router-dom';
import { ROUTES } from '@/constants';

export function redirectByRole(navigate: NavigateFunction, role?: string) {
  if (role === 'platformAdmin') {
    navigate(ROUTES.WORKSPACE);
  } else if (role === 'owner') {
    navigate(ROUTES.OWNER.DASHBOARD);
  } else if (role === 'manager') {
    navigate(ROUTES.ADMIN.DASHBOARD);
  } else if (role === 'chef') {
    navigate(ROUTES.KITCHEN.DASHBOARD);
  } else if (role === 'cashier') {
    navigate(ROUTES.CASHIER.DASHBOARD);
  } else {
    navigate(ROUTES.CUSTOMER.HOME);
  }
}
