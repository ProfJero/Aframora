import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import type { Area, Facility } from './types';

let cache: { areas: Area[]; facilities: Facility[] } | null = null;

/** Areas and facilities change rarely; load once per visit. */
export function useLookups(includeInactive = false) {
  const [data, setData] = useState(cache);

  useEffect(() => {
    if (cache && !includeInactive) return;
    Promise.all([
      supabase.from('areas').select('*').order('sort_order').order('name'),
      supabase.from('facilities').select('*').order('sort_order'),
    ]).then(([a, f]) => {
      const all = { areas: (a.data ?? []) as Area[], facilities: (f.data ?? []) as Facility[] };
      cache = all;
      setData(all);
    });
  }, [includeInactive]);

  const areas = data?.areas ?? [];
  const facilities = data?.facilities ?? [];
  return {
    loaded: !!data,
    areas: includeInactive ? areas : areas.filter((a) => a.active),
    facilities: includeInactive ? facilities : facilities.filter((f) => f.active),
    invalidate: () => {
      cache = null;
    },
  };
}
