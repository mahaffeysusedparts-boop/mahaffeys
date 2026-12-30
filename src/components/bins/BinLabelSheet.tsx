import QRCode from 'react-qr-code';
import { DEFAULT_YARD_NAME } from '@/utils/staffLinks';
import { binQrUrl, type MaterialBinRecord } from '@/utils/materialBins';

export function BinLabelSheet({ bin }: { bin: MaterialBinRecord }) {
  const qrUrl = binQrUrl(bin.code);
  return (
    <article className="bin-label-sheet" aria-label={`Bin label for ${bin.name}`}>
      <p className="bin-label-kicker">{DEFAULT_YARD_NAME}</p>
      <h1 className="bin-label-material">{bin.materialName}</h1>
      <p className="bin-label-name">{bin.name}</p>
      {bin.location ? <p className="bin-label-location">{bin.location}</p> : null}
      <div className="bin-label-qr">
        <QRCode value={qrUrl} size={280} bgColor="#ffffff" fgColor="#000000" level="M" title={`QR code for ${bin.name}`} />
      </div>
      <p className="bin-label-scan">Scan to add / remove / set weight</p>
      <p className="bin-label-url">{qrUrl}</p>
    </article>
  );
}
