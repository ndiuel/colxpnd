'use client';

import { useCallback, useEffect, useState } from 'react';
import { colxpnd, getErrorMessage, type PositionOverview } from '@/lib/sdk-client';

export function usePositions(address: string | null) {
  const [data, setData] = useState<PositionOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!address) {
      setData(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const overview = await colxpnd.positions.get(address);
      setData(overview);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [address]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { data, loading, error, refresh, setData };
}
