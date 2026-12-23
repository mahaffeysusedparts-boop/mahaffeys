import { useEffect, useRef, useState } from 'react';
import {
  getLicensePhotoScan,
  startLicensePhotoScan,
  subscribeLicensePhotoScan,
  type LicenseScanSessionState,
} from '@/services/licenseScanSession';
import type { LicenseScanResult } from '@/services/licenseScanService';

export function useLicensePhotoScan(imageUrl: string | undefined, onResult?: (result: LicenseScanResult) => void) {
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const [state, setState] = useState<LicenseScanSessionState | null>(() => imageUrl ? getLicensePhotoScan(imageUrl) : null);

  useEffect(() => {
    if (!imageUrl) {
      setState(null);
      return;
    }
    void startLicensePhotoScan(imageUrl);
    return subscribeLicensePhotoScan(imageUrl, next => {
      setState(next);
      if (next.result) onResultRef.current?.(next.result);
    });
  }, [imageUrl]);

  return state;
}
