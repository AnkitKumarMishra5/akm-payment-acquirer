import type { NextConfig } from 'next'

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // The acquirer is called by the processor and read by the visualiser; it renders
  // no meaningful UI, so there is nothing to statically optimise.
  output: 'standalone',
}

export default config
