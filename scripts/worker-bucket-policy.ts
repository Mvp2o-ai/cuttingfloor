// The bucket policy that lets the render pool's S3 key into the bucket, made from S3_KEY_PREFIXES
// (packages/core/src/storage/s3-blobs.ts), so the policy and the store's keys can't drift. Prints
// the policy JSON; apply it with the API node's key (PutBucketPolicy) and keep the one before.
//
//   node scripts/worker-bucket-policy.ts <key's project id> <access key id> [bucket]
//
// The key belongs to a project with no buckets (Hetzner keys reach every bucket of their own
// project); the store hands the bucket's owner full control of each object it writes, so the API
// nodes read what a render node made.

import { S3_KEY_PREFIXES } from '../packages/core/src/index.ts';

const [project, key, bucket = 'cuttingfloor-prod'] = process.argv.slice(2);
if (!project || !key) {
  process.stderr.write('usage: worker-bucket-policy.ts <project id> <access key id> [bucket]\n');
  process.exit(1);
}
const principal = { AWS: [`arn:aws:iam:::user/p${project}:${key}`] };
const policy = {
  Version: '2012-10-17',
  Statement: [
    {
      Sid: 'RenderPoolWorkerObjects',
      Effect: 'Allow',
      Principal: principal,
      Action: [
        's3:GetObject',
        's3:PutObject',
        's3:DeleteObject',
        's3:AbortMultipartUpload',
        's3:ListMultipartUploadParts',
      ],
      Resource: S3_KEY_PREFIXES.map((prefix) => `arn:aws:s3:::${bucket}/${prefix}*`),
    },
    {
      Sid: 'RenderPoolWorkerList',
      Effect: 'Allow',
      Principal: principal,
      Action: ['s3:ListBucket', 's3:ListBucketMultipartUploads', 's3:GetBucketLocation'],
      Resource: [`arn:aws:s3:::${bucket}`],
    },
  ],
};
process.stdout.write(`${JSON.stringify(policy, null, 2)}\n`);
