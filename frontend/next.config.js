/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Enable static export for GitHub Pages
  output: 'export',
  // Disable image optimization for static export
  images: {
    unoptimized: true,
  },
  // Base path for GitHub Pages (update this to your repo name if needed)
  // basePath: '/voidtrace',
  // Trailing slash for GitHub Pages compatibility
  trailingSlash: true,
  // Compile code from ../shared and ../agent (outside this folder)
  experimental: { externalDir: true },
  // agent/model-instructions/*.md|txt are imported as raw text system prompts
  webpack: (config) => {
    config.module.rules.push({ test: /\.(md|txt)$/, type: 'asset/source' })
    return config
  },
}

module.exports = nextConfig
