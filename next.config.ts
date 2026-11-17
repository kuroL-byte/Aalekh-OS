/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: [
    '192.168.98.1',
    '192.168.98.1:3000',
    '192.168.1.53',
    '192.168.1.53:3000',
    'localhost',
    'localhost:3000',
  ],
};

export default nextConfig;