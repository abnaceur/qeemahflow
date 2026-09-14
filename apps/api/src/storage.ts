import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
} from 'node:crypto';
import { Socket } from 'node:net';
const bucket = process.env.S3_BUCKET || 'qeemah-evidence';
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT || 'http://127.0.0.1:9000',
  region: process.env.S3_REGION || 'us-east-1',
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY || '',
    secretAccessKey: process.env.S3_SECRET_KEY || '',
  },
});
function key() {
  const k = Buffer.from(process.env.EVIDENCE_ENCRYPTION_KEY || '', 'hex');
  if (k.length !== 32)
    throw new Error('A 32-byte EVIDENCE_ENCRYPTION_KEY is required');
  return k;
}
export async function initStorage() {
  key();
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch (error) {
    if (process.env.DEPLOYMENT_ENV === 'production') throw error;
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
  }
}
export async function putObject(name: string, body: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from(name));
  const encrypted = Buffer.concat([cipher.update(body), cipher.final()]);
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: name,
      Body: Buffer.concat([iv, cipher.getAuthTag(), encrypted]),
      ContentType: 'application/octet-stream',
    }),
  );
}
export async function getObject(name: string) {
  const result = await s3.send(
    new GetObjectCommand({ Bucket: bucket, Key: name }),
  );
  const b = Buffer.from(await result.Body!.transformToByteArray());
  const decipher = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  decipher.setAAD(Buffer.from(name));
  decipher.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([decipher.update(b.subarray(28)), decipher.final()]);
}
export const sha256 = (b: Buffer) =>
  createHash('sha256').update(b).digest('hex');
export async function scan(body: Buffer): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const client = new Socket();
    let result = '';
    client.setTimeout(15000);
    client.on('timeout', () => client.destroy(new Error('Scanner timeout')));
    client.on('error', reject);
    client.on('data', (b) => {
      result += b.toString();
      if (result.includes('\0')) {
        client.end();
        if (result.includes('FOUND')) resolve(false);
        else if (result.includes('OK')) resolve(true);
        else reject(new Error('Scanner failed'));
      }
    });
    client.connect(
      Number(process.env.CLAMAV_PORT || 3310),
      process.env.CLAMAV_HOST || '127.0.0.1',
      () => {
        client.write('zINSTREAM\0');
        for (let i = 0; i < body.length; i += 65536) {
          const chunk = body.subarray(i, i + 65536);
          const size = Buffer.alloc(4);
          size.writeUInt32BE(chunk.length);
          client.write(size);
          client.write(chunk);
        }
        client.write(Buffer.alloc(4));
      },
    );
  });
}
export function inspect(name: string, b: Buffer): string {
  const extension = name.toLowerCase().split('.').pop();
  if (
    extension === 'csv' &&
    !b.includes(0) &&
    !b.subarray(0, 256).toString().trimStart().startsWith('<')
  )
    return 'text/csv';
  if (extension === 'pdf' && b.subarray(0, 5).toString() === '%PDF-')
    return 'application/pdf';
  if (
    extension === 'png' &&
    b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return 'image/png';
  if (
    ['jpg', 'jpeg'].includes(extension || '') &&
    b[0] === 255 &&
    b[1] === 216 &&
    b[2] === 255
  )
    return 'image/jpeg';
  if (
    extension === 'xlsx' &&
    b[0] === 80 &&
    b[1] === 75 &&
    b[2] === 3 &&
    b[3] === 4
  )
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  throw new Error('Supported files: PDF, XLSX, CSV, PNG and JPG.');
}

export async function deleteObject(name: string) {
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: name }));
}
