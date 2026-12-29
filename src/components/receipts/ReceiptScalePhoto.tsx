import { useEffect, useState } from 'react';
import { croppedScaleReceiptPreviewUrl, currentScaleReceiptCrop } from '@/utils/scaleReceiptPhoto';
import { isSavedUploadUrl, serializeScaleReceiptCrop } from '@/utils/scaleReceiptCrop';

interface ReceiptScalePhotoProps {
  url: string;
  label: string;
  className: string;
}

/** Receipt thumbnail. H-Shed scale frames are zoomed for display and print; the saved file stays full-size. */
export function ReceiptScalePhoto({ url, label, className }: ReceiptScalePhotoProps) {
  const [previewUrl, setPreviewUrl] = useState(url);
  const [receiptCrop, setReceiptCrop] = useState<string | undefined>();

  useEffect(() => {
    setPreviewUrl(url);
    setReceiptCrop(undefined);
    if (!isSavedUploadUrl(url)) return;
    let active = true;
    void croppedScaleReceiptPreviewUrl(url, label).then((cropped) => {
      if (!active || !cropped) return;
      setPreviewUrl(cropped);
      setReceiptCrop(serializeScaleReceiptCrop(currentScaleReceiptCrop()));
    });
    return () => { active = false; };
  }, [url, label]);

  return (
    <img
      src={previewUrl}
      alt={label}
      data-print-src={url}
      data-receipt-crop={receiptCrop}
      className={className}
    />
  );
}
