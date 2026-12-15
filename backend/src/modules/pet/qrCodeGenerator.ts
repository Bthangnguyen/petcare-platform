import crypto from 'node:crypto';
import QRCode from 'qrcode';

/** Creates the unique QR code of a pet profile (UC03, basic flow step 5). */
export class QrCodeGenerator {
  /** Unique, hard-to-guess token stored with the pet. */
  generate(): string {
    return crypto.randomBytes(9).toString('base64url');
  }

  /** PNG image of the QR code, as a data URL, without quiet zone (the interface draws the frame). The code contains the address of the pet page. */
  async toDataUrl(qrCode: string): Promise<string> {
    return QRCode.toDataURL(`https://petcare.example/pet/${qrCode}`, {
      margin: 0,
      width: 480,
      errorCorrectionLevel: 'H', // high correction, so that the interface can place a small logo in the middle
      color: { dark: '#2b2118', light: '#ffffff' },
    });
  }
}
