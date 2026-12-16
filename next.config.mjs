/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["snarkjs"],
  outputFileTracingIncludes: {
    "/api/incidentes/zk-verify": ["./zk/build/**/*"],
    "/api/stellar/*": ["./zk/build/verification_key.json"],
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/mapa",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors *" },
        ],
      },
      {
        source: "/(panel|admin|login|recuperar|restablecer)(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
    ]
  },
}

export default nextConfig
