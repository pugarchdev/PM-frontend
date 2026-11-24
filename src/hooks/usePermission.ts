import { useAuth } from '../context/AuthContext.tsx';

/**
 * Custom hook to check if current user has a specific permission key.
 * Dynamically resolves through bypassPermissions (unrestricted) or permissions list.
 */
export function usePermission(key: string): boolean {
  const { hasPermission } = useAuth();
  return hasPermission(key);
}
