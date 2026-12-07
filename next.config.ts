import { withWorkflow } from 'workflow/next';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['natural', 'compromise'],
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  outputFileTracingIncludes: {
    '/api/chatbot/**/*': ['./data/**/*'],
  },
  allowedDevOrigins: [
    '192.168.98.1',
    '192.168.98.1:3000',
    '192.168.1.90',
    '192.168.1.90:3000',
    '192.168.1.53',
    '192.168.1.53:3000',
    'localhost',
    'localhost:3000',
  ],
};

export default withWorkflow(nextConfig);
