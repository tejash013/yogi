import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Input } from '@/components/ui';
import { ROUTES } from '@/constants';
import { authApi } from '@/api';
import { getApiErrorMessage } from '@/api/errors';
import { useToastStore } from '@/store';

export default function ResetPassword() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const showToast = useToastStore((s) => s.showToast);

  const tokenFromUrl = searchParams.get('token') ?? '';
  const emailFromUrl = searchParams.get('email') ?? '';

  const [email, setEmail] = useState(emailFromUrl);
  const [token, setToken] = useState(tokenFromUrl);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email.trim() || !token.trim()) {
      setError('Reset token and email are required. Please open the link from your email.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      await authApi.resetPassword(email.trim(), token.trim(), password);
      showToast('Password updated successfully. Please sign in.', 'success');
      setCompleted(true);
      setTimeout(() => navigate(ROUTES.AUTH.LOGIN, { replace: true }), 1500);
    } catch (err: any) {
      const msg = getApiErrorMessage(err, 'Invalid or expired reset link. Please request a new one.');
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  if (completed) {
    return (
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
          <svg className="h-8 w-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h2 className="text-xl font-bold text-neutral-900 dark:text-white">Password Reset Complete</h2>
        <p className="mt-2 text-sm text-neutral-500">
          Your password has been updated. Redirecting you to login...
        </p>
        <Link
          to={ROUTES.AUTH.LOGIN}
          className="mt-6 inline-block text-sm font-semibold text-primary-600 hover:text-primary-700"
        >
          Go to login
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-8 text-center">
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">
          Reset Password
        </h1>
        <p className="mt-2 text-sm text-neutral-500">
          Enter a new password for your account
        </p>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Email"
          type="email"
          placeholder="your.email@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        {!tokenFromUrl && (
          <Input
            label="Reset Token"
            type="text"
            placeholder="Paste reset token"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            required
          />
        )}
        <Input
          label="New Password"
          type="password"
          placeholder="At least 6 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <Input
          label="Confirm New Password"
          type="password"
          placeholder="Re-enter new password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
        />
        <Button type="submit" fullWidth isLoading={isLoading}>
          Update Password
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-neutral-500">
        Need a fresh link?{' '}
        <Link
          to={ROUTES.AUTH.FORGOT_PASSWORD}
          className="font-medium text-primary-500 hover:text-primary-600"
        >
          Request reset link
        </Link>
      </p>
    </div>
  );
}
