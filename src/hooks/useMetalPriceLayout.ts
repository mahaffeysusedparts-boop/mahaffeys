import { useCallback, useEffect, useState } from 'react';
import { storageService } from '@/services/storageService';
import { METAL_PRICE_LAYOUT_KEY, readMetalPriceLayout, type MetalPriceLayout } from '@/utils/metalPriceLayout';

/** The saved scrap-price arrangement, kept in sync across workstations. */
export function useMetalPriceLayout() {
  const [layout, setLayout] = useState<MetalPriceLayout | null>(() => storageService.getMetalPriceLayout());

  useEffect(() => storageService.subscribe(METAL_PRICE_LAYOUT_KEY, () => {
    const next = storageService.getMetalPriceLayout();
    setLayout((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
  }), []);

  const saveLayout = useCallback((next: MetalPriceLayout) => {
    storageService.saveMetalPriceLayout(next);
    setLayout(readMetalPriceLayout(next));
  }, []);

  const refreshLayout = useCallback(() => {
    setLayout(storageService.getMetalPriceLayout());
  }, []);

  return { layout, saveLayout, refreshLayout };
}
