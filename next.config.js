/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async redirects() {
    return [
      {
        source: '/blog/how-to-find-the-best-deals-near-me',
        destination: '/blog/find-scratch-and-dent-stores-near-me',
        permanent: true,
      },
    ];
  },
};

module.exports = nextConfig;
