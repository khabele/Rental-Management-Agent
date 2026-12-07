/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: { bodySizeLimit: '20mb' }, // lease agreement uploads
  },
};

module.exports = nextConfig;
